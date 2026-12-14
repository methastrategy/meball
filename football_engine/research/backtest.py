"""Leak-free Same-Day Group Split Walk-Forward Backtest, Calibration & Selective Accuracy Tiers."""

from __future__ import annotations

import json
import math
import random
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Sequence, Tuple

from football_engine.evaluation.metrics import calculate_expected_calibration_error
from football_engine.research.ahi import find_fair_ahi_line, settle_ahi_bet
from football_engine.research.calibration import (
    CalibrationArtifact,
    apply_binary_platt,
    apply_temperature_1x2,
    build_calibration_artifact,
)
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
    LEAGUE_RHO_DEFAULTS,
    ModelId,
    PointInTimeForecaster,
    _classify_confidence,
    build_score_distribution,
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


def _evaluate_model_markets(
    paired_records: List[Tuple[ForecastRecord, ResultRevision]],
    odds_map: Dict[str, PreMatchOddsSnapshot],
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

        # Evaluate AHI at Fair Quarter-Line (or market AHh if present)
        odds_snap = odds_map.get(fc.fixture_id)
        target_line = (
            odds_snap.ah_line
            if (odds_snap is not None and odds_snap.ah_line is not None)
            else (dist.fair_ahi_line if dist.fair_ahi_line is not None else -0.5)
        )
        row_ahi = min(dist.ahi_table, key=lambda r: abs(r.line - target_line)) if dist.ahi_table else None
        p_win = row_ahi.win_prob if row_ahi else dist.prob_home
        probs_ahi.append(p_win)
        pnl = settle_ahi_bet(res.home_goals, res.away_goals, target_line, decimal_odds=2.0)
        actual_ahi.append(1 if pnl > 0 else 0)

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
                    best_row = max(dist.ahi_table, key=lambda r: r.win_prob)
                    if best_row.win_prob >= th:
                        pnl = settle_ahi_bet(res.home_goals, res.away_goals, best_row.line, decimal_odds=2.0)
                        if pnl == 0.0:
                            continue  # exclude push from binary hit-rate denominator
                        is_hit = pnl > 0.0
                        selected_probs.append(best_row.win_prob)
                        selected_hits.append(1 if is_hit else 0)
                        if best_row.fair_decimal_odds:
                            selected_fair_odds.append(best_row.fair_decimal_odds)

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
) -> Tuple[ExperimentRunSummary, Dict[ModelId, List[ForecastRecord]]]:
    """Execute leak-free Same-Day Group Split walk-forward evaluation across paired models."""
    fixtures = store.list_fixtures()
    fixtures_by_id = {fx.fixture_id: fx for fx in fixtures}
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

    # Out-of-fold chronological calibration split:
    # Fit Temperature Scaling strictly on first 50% of chronological resolved matches,
    # evaluate selective tiers & out-of-sample metrics on the full paired set (and OOS slice).
    cal_artifact: Optional[CalibrationArtifact] = None
    eval_fixture_ids = paired_fixture_ids
    if len(paired_fixture_ids) >= 200:
        split_idx = len(paired_fixture_ids) // 2
        cal_ids = paired_fixture_ids[:split_idx]
        eval_fixture_ids = paired_fixture_ids[split_idx:]
        cal_source_model = "D03" if "D03" in models else primary_model
        cal_probs: List[Tuple[float, float, float]] = []
        cal_actuals: List[int] = []
        cal_ou_probs: List[float] = []
        cal_ou_actuals: List[int] = []
        cal_btts_probs: List[float] = []
        cal_btts_actuals: List[int] = []
        for fid in cal_ids:
            fc = model_forecasts[cal_source_model][fid]
            res = latest_results[fid]
            if fc.probabilities is None:
                continue
            cal_probs.append((fc.probabilities.prob_home, fc.probabilities.prob_draw, fc.probabilities.prob_away))
            cal_actuals.append(0 if res.home_goals > res.away_goals else (1 if res.home_goals == res.away_goals else 2))
            cal_ou_probs.append(fc.probabilities.prob_over_2_5)
            cal_ou_actuals.append(1 if (res.home_goals + res.away_goals) > 2 else 0)
            cal_btts_probs.append(fc.probabilities.prob_btts_yes)
            cal_btts_actuals.append(1 if (res.home_goals >= 1 and res.away_goals >= 1) else 0)
        cal_cutoff = latest_results[cal_ids[-1]].observed_at
        cal_artifact = build_calibration_artifact(
            cal_cutoff,
            cal_probs,
            cal_actuals,
            binary_datasets={
                "OU_2_5": (cal_ou_probs, cal_ou_actuals),
                "BTTS": (cal_btts_probs, cal_btts_actuals),
            },
        )

        # Apply out-of-fold temperature & binary Platt calibration strictly to out-of-sample eval_fixture_ids
        apply_temp = abs(cal_artifact.temperature_1x2 - 1.0) > 1e-6
        ou_params = cal_artifact.binary_params.get("OU_2_5")
        btts_params = cal_artifact.binary_params.get("BTTS")
        if apply_temp or ou_params is not None or btts_params is not None:
            for m in models:
                if m == "B00":
                    continue
                for fid in eval_fixture_ids:
                    fc = model_forecasts[m][fid]
                    if fc.probabilities is None or fc.lambda_home is None or fc.lambda_away is None:
                        continue
                    dist = fc.probabilities
                    if apply_temp:
                        fx_obj = fixtures_by_id.get(fid)
                        comp = fx_obj.competition_code if fx_obj else ""
                        rho_val = LEAGUE_RHO_DEFAULTS.get(comp, -0.05) if m in ("D03", "S02") else (-0.06 if m == "D02" else 0.0)
                        t1x2 = apply_temperature_1x2(
                            (dist.prob_home, dist.prob_draw, dist.prob_away),
                            cal_artifact.temperature_1x2,
                        )
                        dist = build_score_distribution(
                            fc.lambda_home,
                            fc.lambda_away,
                            rho=rho_val,
                            target_1x2_override=t1x2,
                        )
                    if ou_params is not None:
                        cal_ou = apply_binary_platt(dist.prob_over_2_5, ou_params[0], ou_params[1])
                        dist.prob_over_2_5 = cal_ou
                        dist.prob_under_2_5 = max(0.0, 1.0 - cal_ou)
                    if btts_params is not None:
                        cal_btts = apply_binary_platt(dist.prob_btts_yes, btts_params[0], btts_params[1])
                        dist.prob_btts_yes = cal_btts
                        dist.prob_btts_no = max(0.0, 1.0 - cal_btts)
                    tier, pick = _classify_confidence(dist)
                    fc.probabilities = dist
                    fc.calibration_status = "CALIBRATED"
                    fc.confidence_tier = tier
                    fc.recommended_pick = pick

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
        markets = _evaluate_model_markets(paired, odds_map=odds_map)
        comparison_rows.append(
            ModelComparisonRow(
                model_id=m,
                model_label=model_labels.get(m, m),
                markets=markets,
            )
        )
        confidence_tiers[m] = _evaluate_selective_tiers(paired, odds_map=odds_map)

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
        calibration_info=cal_artifact.model_dump(mode="json") if cal_artifact else None,
        notes=[
            "Paired evaluation over identical resolved out-of-sample fixtures where all models had sufficient coverage.",
            "S02 strictly uses pre-match odds only (closing odds isolated).",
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
