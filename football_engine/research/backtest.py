"""Leak-free Same-Day Group Split Walk-Forward Backtest & Paired Baseline Comparison."""

from __future__ import annotations

import json
import math
import random
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from football_engine.evaluation.metrics import (
    calculate_expected_calibration_error,
    calculate_log_loss,
    calculate_multiclass_brier_score,
    calculate_ranked_probability_score,
)
from football_engine.research.contracts import (
    CanonicalFixture,
    ExperimentDenominator,
    ExperimentRunSummary,
    ForecastRecord,
    IssuanceMode,
    MarketMetricSummary,
    MetricWithCI,
    ModelComparisonRow,
    ResultRevision,
)
from football_engine.research.forecast import ModelId, PointInTimeForecaster
from football_engine.research.store import ResearchStore


def same_day_group_splits(
    items: Sequence[Tuple[CanonicalFixture, datetime]],
) -> List[Tuple[date, List[Tuple[CanonicalFixture, datetime]]]]:
    """Group fixtures by UTC calendar date so same-day matches are never split across folds."""
    grouped: Dict[date, List[Tuple[CanonicalFixture, datetime]]] = defaultdict(list)
    for fx, ko in items:
        ko_utc = ko.astimezone(timezone.utc) if ko.tzinfo else ko.replace(tzinfo=timezone.utc)
        grouped[ko_utc.date()].append((fx, ko_utc))

    ordered_days = sorted(grouped.keys())
    return [
        (day, sorted(grouped[day], key=lambda pair: (pair[1], pair[0].fixture_id)))
        for day in ordered_days
    ]


def _bootstrap_ci(
    values: Sequence[float],
    rng: random.Random,
    n_boot: int = 200,
) -> MetricWithCI:
    if not values:
        return MetricWithCI(value=0.0, ci_lower=0.0, ci_upper=0.0)
    n = len(values)
    mean_val = float(sum(values) / n)
    if n == 1:
        return MetricWithCI(value=mean_val, ci_lower=mean_val, ci_upper=mean_val)

    samples: List[float] = []
    for _ in range(n_boot):
        s = sum(values[rng.randrange(n)] for _ in range(n)) / n
        samples.append(s)
    samples.sort()
    lo_idx = max(0, int(0.025 * n_boot))
    hi_idx = min(n_boot - 1, int(0.975 * n_boot))
    return MetricWithCI(
        value=round(mean_val, 5),
        ci_lower=round(float(samples[lo_idx]), 5),
        ci_upper=round(float(samples[hi_idx]), 5),
    )


def _binary_log_loss_per_sample(probs: Sequence[float], actuals: Sequence[int], eps: float = 1e-15) -> List[float]:
    losses: List[float] = []
    for p, y in zip(probs, actuals):
        pc = min(1.0 - eps, max(eps, p))
        losses.append(-math.log(pc if y == 1 else (1.0 - pc)))
    return losses


def _binary_brier_per_sample(probs: Sequence[float], actuals: Sequence[int]) -> List[float]:
    return [(p - float(y)) ** 2 for p, y in zip(probs, actuals)]


def _multiclass_losses(
    probs: Sequence[Tuple[float, float, float]],
    actuals: Sequence[int],
    eps: float = 1e-15,
) -> Tuple[List[float], List[float], List[float]]:
    ll_list: List[float] = []
    bs_list: List[float] = []
    rps_list: List[float] = []
    for p_tup, y in zip(probs, actuals):
        pc = min(1.0 - eps, max(eps, p_tup[y]))
        ll_list.append(-math.log(pc))
        y_vec = [1.0 if y == c else 0.0 for c in range(3)]
        bs_list.append(sum((p_tup[c] - y_vec[c]) ** 2 for c in range(3)))
        p1, p2, _ = p_tup
        y1, y2, _ = y_vec
        rps_list.append(0.5 * ((p1 - y1) ** 2 + ((p1 + p2) - (y1 + y2)) ** 2))
    return ll_list, bs_list, rps_list


def _evaluate_model_markets(
    paired_records: List[Tuple[ForecastRecord, ResultRevision]],
    seed: int = 20261206,
) -> List[MarketMetricSummary]:
    rng = random.Random(seed)
    if not paired_records:
        return []

    probs_1x2: List[Tuple[float, float, float]] = []
    actual_1x2: List[int] = []
    probs_ou: List[float] = []
    actual_ou: List[int] = []
    probs_btts: List[float] = []
    actual_btts: List[int] = []
    probs_ahi: List[float] = []
    actual_ahi: List[int] = []

    for fc, res in paired_records:
        dist = fc.probabilities
        if dist is None:
            continue
        probs_1x2.append((dist.prob_home, dist.prob_draw, dist.prob_away))
        if res.home_goals > res.away_goals:
            actual_1x2.append(0)
        elif res.home_goals == res.away_goals:
            actual_1x2.append(1)
        else:
            actual_1x2.append(2)

        probs_ou.append(dist.prob_over_2_5)
        actual_ou.append(1 if (res.home_goals + res.away_goals) > 2 else 0)

        probs_btts.append(dist.prob_btts_yes)
        actual_btts.append(1 if (res.home_goals >= 1 and res.away_goals >= 1) else 0)

        # AHI proxy on -0.5 home handicap (Home win vs Draw/Away)
        row_m05 = next((r for r in dist.ahi_table if abs(r.line + 0.5) < 1e-6), None)
        p_ahi_win = row_m05.win_prob if row_m05 else dist.prob_home
        probs_ahi.append(p_ahi_win)
        actual_ahi.append(1 if res.home_goals > res.away_goals else 0)

    n = len(probs_1x2)
    ll_1x2, bs_1x2, rps_1x2 = _multiclass_losses(probs_1x2, actual_1x2)
    ece_1x2 = calculate_expected_calibration_error(
        [p[0] for p in probs_1x2],
        [1 if a == 0 else 0 for a in actual_1x2],
        num_bins=10,
    )

    ll_ou = _binary_log_loss_per_sample(probs_ou, actual_ou)
    bs_ou = _binary_brier_per_sample(probs_ou, actual_ou)
    ece_ou = calculate_expected_calibration_error(probs_ou, actual_ou, num_bins=10)

    ll_btts = _binary_log_loss_per_sample(probs_btts, actual_btts)
    bs_btts = _binary_brier_per_sample(probs_btts, actual_btts)
    ece_btts = calculate_expected_calibration_error(probs_btts, actual_btts, num_bins=10)

    ll_ahi = _binary_log_loss_per_sample(probs_ahi, actual_ahi)
    bs_ahi = _binary_brier_per_sample(probs_ahi, actual_ahi)
    ece_ahi = calculate_expected_calibration_error(probs_ahi, actual_ahi, num_bins=10)

    return [
        MarketMetricSummary(
            market="1X2",
            n_resolved=n,
            log_loss=_bootstrap_ci(ll_1x2, rng),
            brier_score=_bootstrap_ci(bs_1x2, rng),
            rps=_bootstrap_ci(rps_1x2, rng),
            ece=round(ece_1x2, 5),
        ),
        MarketMetricSummary(
            market="OU_2_5",
            n_resolved=n,
            log_loss=_bootstrap_ci(ll_ou, rng),
            brier_score=_bootstrap_ci(bs_ou, rng),
            rps=None,
            ece=round(ece_ou, 5),
        ),
        MarketMetricSummary(
            market="BTTS",
            n_resolved=n,
            log_loss=_bootstrap_ci(ll_btts, rng),
            brier_score=_bootstrap_ci(bs_btts, rng),
            rps=None,
            ece=round(ece_btts, 5),
        ),
        MarketMetricSummary(
            market="AHI_PROXY",
            n_resolved=n,
            log_loss=_bootstrap_ci(ll_ahi, rng),
            brier_score=_bootstrap_ci(bs_ahi, rng),
            rps=None,
            ece=round(ece_ahi, 5),
        ),
    ]


def run_walk_forward_backtest(
    store: ResearchStore,
    experiment_id: str,
    mode: IssuanceMode = "HISTORICAL_REPLAY",
    models: Sequence[ModelId] = ("D02", "E02", "B00"),
    min_matches: int = 5,
    cutoff_hours_before_kickoff: float = 1.0,
) -> Tuple[ExperimentRunSummary, Dict[ModelId, List[ForecastRecord]]]:
    """Execute leak-free Same-Day Group Split walk-forward evaluation across paired models."""
    fixtures = store.list_fixtures()
    latest_frev = store.as_of_fixture_revisions(datetime(2099, 1, 1, tzinfo=timezone.utc))
    latest_results = {
        r.fixture_id: r for r in store.as_of_results(datetime(2099, 1, 1, tzinfo=timezone.utc), mode=mode)
    }

    requested = len(fixtures)
    exclusions: Dict[str, int] = defaultdict(int)
    eligible_pairs: List[Tuple[CanonicalFixture, datetime]] = []

    for fx in fixtures:
        frev = latest_frev.get(fx.fixture_id)
        if frev is None:
            exclusions["MISSING_SCHEDULE_REVISION"] += 1
            continue
        if frev.status == "CANCELLED":
            exclusions["CANCELLED_FIXTURE"] += 1
            continue
        eligible_pairs.append((fx, frev.kickoff_utc))

    eligible = len(eligible_pairs)
    day_groups = same_day_group_splits(eligible_pairs)
    forecaster = PointInTimeForecaster(store, min_matches=min_matches)

    model_forecasts: Dict[ModelId, Dict[str, ForecastRecord]] = {m: {} for m in models}

    for day, group in day_groups:
        # Day-level cutoff guarantees zero same-day leakage and order invariance
        day_cutoff = datetime(day.year, day.month, day.day, 0, 0, tzinfo=timezone.utc) - timedelta(
            seconds=1
        )
        as_of_res = store.as_of_results(day_cutoff, mode=mode)
        as_of_frev = store.as_of_fixture_revisions(day_cutoff)

        for fx, ko_utc in group:
            cutoff_utc = ko_utc - timedelta(hours=cutoff_hours_before_kickoff)
            # If kickoff is later in the day, as_of_res from day_cutoff still excludes same-day results
            # because same-day results are observed at kickoff + 2h.
            for m in models:
                fc = forecaster.forecast_fixture(
                    fx,
                    cutoff_utc=cutoff_utc,
                    mode=mode,
                    model_id=m,
                    precomputed_results=as_of_res,
                    precomputed_frev=as_of_frev,
                )
                model_forecasts[m][fx.fixture_id] = fc

    # Paired eligible set: fixtures where ALL compared models are AVAILABLE and have a resolved result
    primary_model = models[0]
    forecasted_count = sum(
        1 for fc in model_forecasts[primary_model].values() if fc.disposition == "AVAILABLE"
    )
    abstained_count = sum(
        1 for fc in model_forecasts[primary_model].values() if fc.disposition == "ABSTAIN"
    )

    paired_fixture_ids: List[str] = []
    for fx, _ in eligible_pairs:
        fid = fx.fixture_id
        if fid not in latest_results:
            exclusions["UNRESOLVED_RESULT"] += 1
            continue
        if all(model_forecasts[m][fid].disposition == "AVAILABLE" for m in models):
            paired_fixture_ids.append(fid)
        else:
            exclusions["ABSTAINED_COLD_START_OR_COVERAGE"] += 1

    model_labels: Dict[str, str] = {
        "D02": "D02 · Dixon-Coles + Dynamic Elo",
        "E02": "E02 · Dynamic Elo Only",
        "B00": "B00 · League Prior Baseline",
    }

    comparison_rows: List[ModelComparisonRow] = []
    for m in models:
        paired = [(model_forecasts[m][fid], latest_results[fid]) for fid in paired_fixture_ids]
        markets = _evaluate_model_markets(paired)
        comparison_rows.append(
            ModelComparisonRow(
                model_id=m,
                model_label=model_labels.get(m, m),
                markets=markets,
            )
        )

    summary = ExperimentRunSummary(
        experiment_id=experiment_id,
        dataset_version=store.dataset_version,
        created_at=datetime.now(timezone.utc),
        issuance_mode=mode,
        split_policy="same_day_group_walk_forward",
        input_manifest_hash=store.input_manifest_hash(),
        denominator=ExperimentDenominator(
            requested=requested,
            eligible=eligible,
            forecasted=forecasted_count,
            abstained=abstained_count,
            resolved=len(paired_fixture_ids),
            exclusions=dict(exclusions),
        ),
        models=comparison_rows,
        notes=[
            "Paired evaluation over identical resolved fixtures where all models had sufficient coverage.",
            "2025/26 season strictly excluded by admission policy.",
        ],
    )

    # Persist experiment artifact under data/research/<dataset_version>/experiments/
    exp_dir = store.dataset_dir / "experiments"
    exp_dir.mkdir(parents=True, exist_ok=True)
    (exp_dir / f"{experiment_id}.json").write_text(summary.model_dump_json(indent=2), encoding="utf-8")

    forecasts_out: Dict[ModelId, List[ForecastRecord]] = {
        m: list(model_forecasts[m].values()) for m in models
    }
    forecasts_payload = [fc.model_dump(mode="json") for fc in forecasts_out[primary_model]]
    (exp_dir / f"{experiment_id}_forecasts.json").write_text(
        json.dumps(forecasts_payload, indent=2), encoding="utf-8"
    )

    return summary, forecasts_out
