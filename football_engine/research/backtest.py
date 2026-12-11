"""Leak-free Same-Day Group Split Walk-Forward Backtest, Calibration & Selective Accuracy Tiers."""

from __future__ import annotations

import json
import math
import random
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from football_engine.evaluation.metrics import calculate_expected_calibration_error
from football_engine.research.ahi import classify_ahi_outcome
from football_engine.research.calibration import CalibrationArtifact, build_calibration_artifact
from football_engine.research.contracts import (
    CanonicalFixture,
    ConfidenceTierMetrics,
    ExperimentDenominator,
    ExperimentRunSummary,
    ForecastRecord,
    IssuanceMode,
    MarketMetricSummary,
    MetricWithCI,
    ModelComparisonRow,
    PreMatchOddsSnapshot,
    ResultRevision,
)
from football_engine.research.forecast import (
    ModelId,
    PointInTimeForecaster,
    _classify_confidence,
    _derive_from_matrix,
    _rescale_matrix_1x2,
    with_observed_handicap,
)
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


def wilson_ci_pct(hits: int, n: int, z: float = 1.95996) -> Tuple[float, float]:
    """Return 95% Wilson score confidence interval in percentage [0, 100]."""
    if n <= 0:
        return (0.0, 0.0)
    p = hits / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * n)) / n)) / denom
    return (round(max(0.0, (center - half) * 100.0), 2), round(min(100.0, (center + half) * 100.0), 2))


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


# Common home lines chosen before evaluation. The same fixtures and lines are scored for every model.
AHI_EVALUATION_LINES = (-1.0, -0.75, -0.25, 0.0, 0.25, 0.75, 1.0)
AHI_CODES = ("FW", "HW", "P", "HL", "FL")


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
    ll_ahi: List[float] = []
    bs_ahi: List[float] = []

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

        settled = {row.line: row for row in dist.ahi_table}
        line_log_losses = []
        line_brier_scores = []
        for line in AHI_EVALUATION_LINES:
            row = settled[line]
            probs = (row.p_full_win, row.p_half_win, row.p_push, row.p_half_loss, row.p_full_loss)
            code, _ = classify_ahi_outcome(res.home_goals, res.away_goals, line)
            actual = AHI_CODES.index(code)
            best = max(range(len(probs)), key=probs.__getitem__)
            probs_ahi.append(probs[best])
            actual_ahi.append(int(best == actual))
            line_log_losses.append(-math.log(max(1e-15, probs[actual])))
            line_brier_scores.append(sum((p - (i == actual)) ** 2 for i, p in enumerate(probs)))
        ll_ahi.append(sum(line_log_losses) / len(AHI_EVALUATION_LINES))
        bs_ahi.append(sum(line_brier_scores) / len(AHI_EVALUATION_LINES))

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
            market="AHI_FAIR",
            n_resolved=n,
            log_loss=_bootstrap_ci(ll_ahi, rng),
            brier_score=_bootstrap_ci(bs_ahi, rng),
            rps=None,
            ece=round(ece_ahi, 5),
        ),
    ]


def _evaluate_selective_tiers(
    paired_records: List[Tuple[ForecastRecord, ResultRevision]],
    odds_map: Dict[str, PreMatchOddsSnapshot],
    thresholds: Sequence[float] = (0.60, 0.65, 0.70, 0.75, 0.80),
) -> List[ConfidenceTierMetrics]:
    """Compute selective hit rate, Wilson 95% CI, coverage, and realized ROI across confidence tiers."""
    total_n = len(paired_records)
    if total_n == 0:
        return []

    rows_out: List[ConfidenceTierMetrics] = []
    markets = ("1X2", "DOUBLE_CHANCE", "OU_2_5", "AHI_FAIR")

    for market in markets:
        for th in thresholds:
            selected_probs: List[float] = []
            selected_hits: List[int] = []
            selected_fair_odds: List[float] = []
            selected_rois: List[float] = []

            for fc, res in paired_records:
                dist = fc.probabilities
                if dist is None:
                    continue
                odds_snap = odds_map.get(fc.fixture_id)
                if odds_snap is not None and not odds_snap.available_at(fc.data_cutoff_at):
                    odds_snap = None

                if market == "1X2":
                    opts = [
                        ("H", dist.prob_home, res.home_goals > res.away_goals, odds_snap.odds_home if odds_snap else None),
                        ("D", dist.prob_draw, res.home_goals == res.away_goals, odds_snap.odds_draw if odds_snap else None),
                        ("A", dist.prob_away, res.home_goals < res.away_goals, odds_snap.odds_away if odds_snap else None),
                    ]
                    _, p_best, is_hit, m_odds = max(opts, key=lambda x: x[1])
                    if p_best >= th:
                        selected_probs.append(p_best)
                        selected_hits.append(1 if is_hit else 0)
                        selected_fair_odds.append(1.0 / max(1e-6, p_best))
                        if m_odds is not None and m_odds > 1.0:
                            selected_rois.append((m_odds - 1.0) if is_hit else -1.0)

                elif market == "DOUBLE_CHANCE":
                    p1x = dist.prob_dc_1x
                    px2 = dist.prob_dc_x2
                    if p1x >= px2:
                        p_best = p1x
                        is_hit = res.home_goals >= res.away_goals
                    else:
                        p_best = px2
                        is_hit = res.away_goals >= res.home_goals
                    if p_best >= th:
                        selected_probs.append(p_best)
                        selected_hits.append(1 if is_hit else 0)
                        selected_fair_odds.append(1.0 / max(1e-6, p_best))

                elif market == "OU_2_5":
                    tot = res.home_goals + res.away_goals
                    if dist.prob_over_2_5 >= dist.prob_under_2_5:
                        p_best = dist.prob_over_2_5
                        is_hit = tot > 2
                        m_odds = odds_snap.over_2_5_odds if odds_snap else None
                    else:
                        p_best = dist.prob_under_2_5
                        is_hit = tot <= 2
                        m_odds = odds_snap.under_2_5_odds if odds_snap else None
                    if p_best >= th:
                        selected_probs.append(p_best)
                        selected_hits.append(1 if is_hit else 0)
                        selected_fair_odds.append(1.0 / max(1e-6, p_best))
                        if m_odds is not None and m_odds > 1.0:
                            selected_rois.append((m_odds - 1.0) if is_hit else -1.0)

                elif market == "AHI_FAIR":
                    if not dist.ahi_table:
                        continue
                    row = next(row for row in dist.ahi_table if row.line == -0.75)
                    home_win = row.p_full_win + row.p_half_win
                    away_win = row.p_full_loss + row.p_half_loss
                    p_best = max(home_win, away_win)
                    if p_best >= th:
                        _, settlement = classify_ahi_outcome(res.home_goals, res.away_goals, row.line)
                        is_hit = settlement > 0 if home_win >= away_win else settlement < 0
                        selected_probs.append(p_best)
                        selected_hits.append(int(is_hit))

            n_sel = len(selected_hits)
            if n_sel == 0:
                rows_out.append(
                    ConfidenceTierMetrics(
                        market=market,
                        threshold=th,
                        n_selected=0,
                        coverage_pct=0.0,
                        hit_rate_pct=0.0,
                        ci_lower=0.0,
                        ci_upper=0.0,
                        avg_fair_odds=None,
                        realized_roi_pct=None,
                        ece=None,
                    )
                )
                continue

            hits = sum(selected_hits)
            lo, hi = wilson_ci_pct(hits, n_sel)
            ece_val = calculate_expected_calibration_error(selected_probs, selected_hits, num_bins=5)
            rows_out.append(
                ConfidenceTierMetrics(
                    market=market,
                    threshold=th,
                    n_selected=n_sel,
                    coverage_pct=round((n_sel / total_n) * 100.0, 2),
                    hit_rate_pct=round((hits / n_sel) * 100.0, 2),
                    ci_lower=lo,
                    ci_upper=hi,
                    avg_fair_odds=round(sum(selected_fair_odds) / len(selected_fair_odds), 3)
                    if selected_fair_odds
                    else None,
                    realized_roi_pct=round((sum(selected_rois) / len(selected_rois)) * 100.0, 2)
                    if selected_rois
                    else None,
                    ece=round(ece_val, 5),
                )
            )
    return rows_out


def run_walk_forward_backtest(
    store: ResearchStore,
    experiment_id: str,
    mode: IssuanceMode = "HISTORICAL_REPLAY",
    models: Sequence[ModelId] = ("D02", "E02", "B00"),
    min_matches: int = 5,
    cutoff_hours_before_kickoff: float = 1.0,
    *,
    fit_outcome_bias: bool = True,
) -> Tuple[ExperimentRunSummary, Dict[ModelId, List[ForecastRecord]]]:
    """Execute leak-free Same-Day Group Split walk-forward evaluation across paired models."""
    fixtures = store.list_fixtures()
    latest_frev = store.as_of_fixture_revisions(datetime(2099, 1, 1, tzinfo=timezone.utc))
    latest_results = {
        r.fixture_id: r for r in store.as_of_results(datetime(2099, 1, 1, tzinfo=timezone.utc), mode=mode)
    }
    odds_map = store.list_pre_match_odds()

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

    # Incremental day-by-day chronological replay (zero same-day leakage, order-invariant)
    for day, group in day_groups:
        day_cutoff = datetime(day.year, day.month, day.day, 0, 0, tzinfo=timezone.utc) - timedelta(
            seconds=1
        )
        as_of_res = store.as_of_results(day_cutoff, mode=mode)
        as_of_frev = store.as_of_fixture_revisions(day_cutoff)

        for fx, ko_utc in group:
            cutoff_utc = ko_utc - timedelta(hours=cutoff_hours_before_kickoff)
            results_at_cutoff = as_of_res
            schedules_at_cutoff = as_of_frev
            if cutoff_utc < day_cutoff:
                results_at_cutoff = store.as_of_results(cutoff_utc, mode=mode)
                schedules_at_cutoff = store.as_of_fixture_revisions(cutoff_utc)
            for m in models:
                fc = forecaster.forecast_fixture(
                    fx,
                    cutoff_utc=cutoff_utc,
                    mode=mode,
                    model_id=m,
                    precomputed_results=results_at_cutoff,
                    precomputed_frev=schedules_at_cutoff,
                )
                model_forecasts[m][fx.fixture_id] = fc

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
        if fid not in latest_results or not latest_results[fid].is_regulation_time:
            exclusions["UNRESOLVED_RESULT"] += 1
            continue
        if all(model_forecasts[m][fid].disposition == "AVAILABLE" for m in models):
            paired_fixture_ids.append(fid)
        else:
            exclusions["ABSTAINED_COLD_START_OR_COVERAGE"] += 1

    paired_fixture_ids.sort(key=lambda fid: model_forecasts[primary_model][fid].data_cutoff_at)

    # Fit each model only on results known before the first evaluation day.
    artifacts: Dict[str, CalibrationArtifact] = {}
    eval_fixture_ids = paired_fixture_ids
    if len(paired_fixture_ids) >= 200:
        split_idx = len(paired_fixture_ids) // 2
        boundary = model_forecasts[primary_model][paired_fixture_ids[split_idx]].data_cutoff_at
        boundary = boundary.replace(hour=0, minute=0, second=0, microsecond=0)
        cal_ids = [fid for fid in paired_fixture_ids
                   if model_forecasts[primary_model][fid].data_cutoff_at < boundary]
        cal_results = {res.fixture_id: res for res in store.as_of_results(boundary, mode=mode)
                       if res.observed_at < boundary and res.effective_from < boundary and res.is_regulation_time}
        cal_ids = [fid for fid in cal_ids if fid in cal_results]
        if len(cal_ids) >= 100:
            eval_fixture_ids = [fid for fid in paired_fixture_ids
                                if model_forecasts[primary_model][fid].data_cutoff_at >= boundary]
            cal_cutoff = max(max(cal_results[fid].observed_at, cal_results[fid].effective_from) for fid in cal_ids)
            for m in models:
                if m == "B00":
                    continue
                distributions = [model_forecasts[m][fid].probabilities for fid in cal_ids]
                cal_probs = [(d.prob_home, d.prob_draw, d.prob_away) for d in distributions if d is not None]
                cal_actuals = [
                    0 if res.home_goals > res.away_goals else (1 if res.home_goals == res.away_goals else 2)
                    for res in (cal_results[fid] for fid in cal_ids)
                ]
                artifact = build_calibration_artifact(
                    cal_cutoff, cal_probs, cal_actuals, fit_outcome_bias=fit_outcome_bias and m == "D03"
                )
                artifacts[m] = artifact
                for fid in eval_fixture_ids:
                    fc = model_forecasts[m][fid]
                    dist = fc.probabilities
                    if dist is None:
                        continue
                    target = artifact.apply_1x2((dist.prob_home, dist.prob_draw, dist.prob_away))
                    matrix = _rescale_matrix_1x2(np.asarray(dist.matrix), target)
                    fc.probabilities = with_observed_handicap(
                        _derive_from_matrix(matrix, dist.tail_mass_truncated),
                        odds_map.get(fid),
                        fc.data_cutoff_at,
                    )
                    fc.calibration_status = "CALIBRATED"
                    fc.confidence_tier, fc.recommended_pick = _classify_confidence(fc.probabilities)

    model_labels: Dict[str, str] = {
        "D03": "D03 · Pure-Stats (Per-League DC + Shot/SoT xG + Elo)",
        "S02": "S02 · Market-Anchored (D03 + Shin Pre-Match Prior)",
        "D02": "D02 · Dixon-Coles + Dynamic Elo",
        "E02": "E02 · Dynamic Elo Only",
        "B00": "B00 · League Prior Baseline",
    }

    comparison_rows: List[ModelComparisonRow] = []
    confidence_tiers: Dict[str, List[ConfidenceTierMetrics]] = {}
    for m in models:
        paired = [(model_forecasts[m][fid], latest_results[fid]) for fid in eval_fixture_ids]
        markets = _evaluate_model_markets(paired)
        comparison_rows.append(
            ModelComparisonRow(
                model_id=m,
                model_label=model_labels.get(m, m),
                markets=markets,
            )
        )
        confidence_tiers[m] = _evaluate_selective_tiers(paired, odds_map=odds_map)

    cal_artifact = artifacts.get(primary_model) or next(iter(artifacts.values()), None)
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
            resolved=len(eval_fixture_ids),
            exclusions=dict(exclusions),
        ),
        models=comparison_rows,
        confidence_tiers=confidence_tiers,
        calibration_info={
            **cal_artifact.model_dump(mode="json"),
            "by_model": {model: artifact.model_dump(mode="json") for model, artifact in artifacts.items()},
        } if cal_artifact else None,
        notes=[
            "Paired evaluation over identical resolved out-of-sample fixtures where all models had sufficient coverage.",
            "Handicap scores all five regulation settlement outcomes over common fixed quarter-lines.",
            "Handicap confidence tiers use home -0.75 or the corresponding away +0.75.",
            "Calibration uses only regulation results available before the held-out evaluation period.",
            "2025/26 season strictly excluded by admission policy.",
        ],
    )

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
