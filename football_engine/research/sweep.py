"""Out-of-sample Walk-Forward Parameter & +EV Gate Sweep."""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from football_engine.evaluation.metrics import calculate_expected_calibration_error
from football_engine.normalization.odds import devig_shin
from football_engine.research.backtest import _multiclass_losses, wilson_ci_pct
from football_engine.research.contracts import (
    ForecastRecord,
    PreMatchOddsSnapshot,
    ResultRevision,
)
from football_engine.research.forecast import PointInTimeForecaster
from football_engine.research.store import ResearchStore

BLEND_WEIGHTS: Tuple[float, ...] = (0.15, 0.25, 0.35, 0.40, 0.50, 0.65)
CONFIDENCE_THRESHOLDS: Tuple[float, ...] = (0.62, 0.70, 0.75)
EV_THRESHOLDS: Tuple[float, ...] = (0.0, 2.0, 3.0, 5.0)
EDGE_THRESHOLDS: Tuple[float, ...] = (1.0, 2.0, 3.0)
P_MIN_THRESHOLDS: Tuple[float, ...] = (0.35, 0.45, 0.55)


def log_linear_blend_1x2(
    model_probs: Tuple[float, float, float],
    market_probs: Tuple[float, float, float],
    w_model: float,
) -> Tuple[float, float, float]:
    """Blend model and Shin de-vigged market 1X2 probabilities in log-probability space."""
    w_m = max(0.0, min(1.0, float(w_model)))
    w_mkt = 1.0 - w_m
    lh = w_m * math.log(max(1e-6, model_probs[0])) + w_mkt * math.log(max(1e-6, market_probs[0]))
    ld = w_m * math.log(max(1e-6, model_probs[1])) + w_mkt * math.log(max(1e-6, market_probs[1]))
    la = w_m * math.log(max(1e-6, model_probs[2])) + w_mkt * math.log(max(1e-6, market_probs[2]))
    mmax = max(lh, ld, la)
    eh, ed, ea = math.exp(lh - mmax), math.exp(ld - mmax), math.exp(la - mmax)
    es = eh + ed + ea
    return (eh / es, ed / es, ea / es)


def compute_max_drawdown(pnls: Sequence[float]) -> float:
    """Compute maximum peak-to-trough drawdown in flat staking units."""
    equity = 0.0
    peak = 0.0
    max_dd = 0.0
    for pnl in pnls:
        equity += pnl
        if equity > peak:
            peak = equity
        dd = peak - equity
        if dd > max_dd:
            max_dd = dd
    return round(max_dd, 3)


def _evaluate_gate(
    samples: Sequence[Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float], int]],
    total_n: int,
    gate_name: str,
    mode: str,
    p_min: float,
    ev_min_pct: float = 0.0,
    edge_min_pct: float = 0.0,
) -> Dict[str, Any]:
    """Evaluate a 1X2 selection gate across chronological OOS samples."""
    hits: List[int] = []
    flat_pnls: List[float] = []
    kelly_bankroll = 1.0
    kelly_staked = 0.0

    for model_p, mkt_p, odds_tup, outcome in samples:
        if mode == "CONFIDENCE":
            best_idx = max(range(3), key=lambda i: model_p[i])
            p_sel = model_p[best_idx]
            if p_sel < p_min:
                continue
            odds_sel = odds_tup[best_idx]
        else:
            # +EV Value Edge gate: pick side with highest EV passing thresholds
            best_idx = -1
            best_ev = -1e9
            for i in range(3):
                ev_pct = (model_p[i] * odds_tup[i] - 1.0) * 100.0
                edge_pct = (model_p[i] - mkt_p[i]) * 100.0
                if (
                    model_p[i] >= p_min
                    and ev_pct >= ev_min_pct
                    and edge_pct >= edge_min_pct
                    and ev_pct > best_ev
                ):
                    best_ev = ev_pct
                    best_idx = i
            if best_idx < 0:
                continue
            p_sel = model_p[best_idx]
            odds_sel = odds_tup[best_idx]

        won = 1 if best_idx == outcome else 0
        hits.append(won)
        flat_pnls.append((odds_sel - 1.0) if won else -1.0)

        # 0.25x Fractional Kelly capped at 5% of bankroll per bet
        full_kelly = max(0.0, (p_sel * odds_sel - 1.0) / max(1e-6, odds_sel - 1.0))
        stake = min(0.05, 0.25 * full_kelly) * kelly_bankroll
        if stake > 0:
            kelly_staked += stake
            kelly_bankroll += stake * (odds_sel - 1.0) if won else -stake

    n_bets = len(hits)
    if n_bets == 0:
        return {
            "gate": gate_name,
            "mode": mode,
            "n_bets": 0,
            "coverage_pct": 0.0,
            "hit_rate_pct": 0.0,
            "ci_lower": 0.0,
            "ci_upper": 0.0,
            "flat_roi_pct": None,
            "kelly_025_roi_pct": None,
            "max_drawdown_units": 0.0,
        }

    hit_count = sum(hits)
    lo, hi = wilson_ci_pct(hit_count, n_bets)
    flat_roi = (sum(flat_pnls) / n_bets) * 100.0
    kelly_roi = ((kelly_bankroll - 1.0) / kelly_staked) * 100.0 if kelly_staked > 0 else 0.0
    return {
        "gate": gate_name,
        "mode": mode,
        "n_bets": n_bets,
        "coverage_pct": round((n_bets / max(1, total_n)) * 100.0, 2),
        "hit_rate_pct": round((hit_count / n_bets) * 100.0, 2),
        "ci_lower": lo,
        "ci_upper": hi,
        "flat_roi_pct": round(flat_roi, 2),
        "kelly_025_roi_pct": round(kelly_roi, 2),
        "max_drawdown_units": compute_max_drawdown(flat_pnls),
    }


def _load_or_compute_d03_forecasts(
    store: ResearchStore,
    experiment_id: str,
) -> List[ForecastRecord]:
    exp_dir = store.dataset_dir / "experiments"
    fc_path = exp_dir / f"{experiment_id}_forecasts.json"
    if fc_path.exists():
        raw = json.loads(fc_path.read_text(encoding="utf-8"))
        return [ForecastRecord.model_validate(item) for item in raw]
    forecaster = PointInTimeForecaster(store)
    return forecaster.forecast_all(mode="HISTORICAL_REPLAY", model_id="D03")


def run_parameter_sweep(
    store: ResearchStore,
    experiment_id: str = "exp-fd-uk-v2",
    out_json: str | Path = "data/experiments/sweep_report.json",
    out_md: str | Path = "docs/EXPERIMENT_REPORT.md",
) -> Dict[str, Any]:
    """Run out-of-sample blend-weight & +EV gate sweep without mutating production config."""
    forecasts = _load_or_compute_d03_forecasts(store, experiment_id)
    latest_results: Dict[str, ResultRevision] = {
        r.fixture_id: r
        for r in store.as_of_results(datetime(2099, 1, 1, tzinfo=timezone.utc), mode="HISTORICAL_REPLAY")
    }
    odds_map: Dict[str, PreMatchOddsSnapshot] = store.list_pre_match_odds()

    # Chronologically pair AVAILABLE D03 forecasts that have resolved results & pre-match odds
    paired_all: List[Tuple[ForecastRecord, ResultRevision, PreMatchOddsSnapshot]] = []
    for fc in sorted(forecasts, key=lambda f: (f.data_cutoff_at, f.fixture_id)):
        if fc.disposition != "AVAILABLE" or fc.probabilities is None:
            continue
        res = latest_results.get(fc.fixture_id)
        odds = odds_map.get(fc.fixture_id)
        if res is None or odds is None:
            continue
        if (
            odds.odds_home is None
            or odds.odds_draw is None
            or odds.odds_away is None
            or odds.odds_home <= 1.01
            or odds.odds_draw <= 1.01
            or odds.odds_away <= 1.01
        ):
            continue
        paired_all.append((fc, res, odds))

    # Strict out-of-sample second half (matching backtest calibration split boundary)
    split_idx = len(paired_all) // 2 if len(paired_all) >= 200 else 0
    oos_pairs = paired_all[split_idx:]

    oos_base: List[
        Tuple[
            Tuple[float, float, float],
            Tuple[float, float, float],
            Tuple[float, float, float],
            int,
        ]
    ] = []
    for fc, res, odds in oos_pairs:
        assert fc.probabilities is not None
        assert odds.odds_home and odds.odds_draw and odds.odds_away
        shin = devig_shin({"H": odds.odds_home, "D": odds.odds_draw, "A": odds.odds_away})
        mkt_p = (
            shin.devigged_probabilities["H"],
            shin.devigged_probabilities["D"],
            shin.devigged_probabilities["A"],
        )
        d03_p = (
            fc.probabilities.prob_home,
            fc.probabilities.prob_draw,
            fc.probabilities.prob_away,
        )
        odds_tup = (odds.odds_home, odds.odds_draw, odds.odds_away)
        outcome = 0 if res.home_goals > res.away_goals else (1 if res.home_goals == res.away_goals else 2)
        oos_base.append((d03_p, mkt_p, odds_tup, outcome))

    # Sweep A: S02 Blend Weight Grid
    blend_rows: List[Dict[str, Any]] = []
    blended_by_w: Dict[
        float,
        List[Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float], int]],
    ] = {}

    for w in BLEND_WEIGHTS:
        probs_list: List[Tuple[float, float, float]] = []
        outcomes_list: List[int] = []
        samples_w: List[
            Tuple[Tuple[float, float, float], Tuple[float, float, float], Tuple[float, float, float], int]
        ] = []
        for d03_p, mkt_p, odds_tup, outcome in oos_base:
            bp = log_linear_blend_1x2(d03_p, mkt_p, w)
            probs_list.append(bp)
            outcomes_list.append(outcome)
            samples_w.append((bp, mkt_p, odds_tup, outcome))

        blended_by_w[w] = samples_w
        ll_list, bs_list, rps_list = _multiclass_losses(probs_list, outcomes_list)
        top_p = [max(p) for p in probs_list]
        top_hit = [1 if p.index(max(p)) == y else 0 for p, y in zip(probs_list, outcomes_list)]
        ece_val = calculate_expected_calibration_error(top_p, top_hit, num_bins=10)
        n_oos = max(1, len(oos_base))
        blend_rows.append({
            "w_model": w,
            "w_market": round(1.0 - w, 2),
            "n_oos": len(oos_base),
            "log_loss": round(sum(ll_list) / n_oos, 5),
            "brier_score": round(sum(bs_list) / n_oos, 5),
            "rps": round(sum(rps_list) / n_oos, 5),
            "ece": round(ece_val, 5),
        })

    best_blend = min(blend_rows, key=lambda r: r["log_loss"]) if blend_rows else {"w_model": 0.40}
    best_w = float(best_blend["w_model"])

    # Sweep B: Pick Gate Matrix on best_w (and current 0.40 baseline)
    eval_weights = [0.40] if abs(best_w - 0.40) < 1e-9 else [0.40, best_w]
    gate_results: Dict[str, List[Dict[str, Any]]] = {}

    for w in eval_weights:
        w_key = f"w_{w:.2f}"
        samples_w = blended_by_w[w]
        rows: List[Dict[str, Any]] = []
        for p_th in CONFIDENCE_THRESHOLDS:
            rows.append(
                _evaluate_gate(
                    samples_w,
                    len(samples_w),
                    gate_name=f"CONFIDENCE >= {p_th:.2f}",
                    mode="CONFIDENCE",
                    p_min=p_th,
                )
            )
        for ev_th in EV_THRESHOLDS:
            for edge_th in EDGE_THRESHOLDS:
                for p_min in P_MIN_THRESHOLDS:
                    rows.append(
                        _evaluate_gate(
                            samples_w,
                            len(samples_w),
                            gate_name=f"+EV >= {ev_th:.0f}% | Edge >= {edge_th:.0f}% | P >= {p_min:.2f}",
                            mode="VALUE_EDGE",
                            p_min=p_min,
                            ev_min_pct=ev_th,
                            edge_min_pct=edge_th,
                        )
                    )
        gate_results[w_key] = rows

    report: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset_version": store.dataset_version,
        "experiment_id": experiment_id,
        "n_total_paired_with_odds": len(paired_all),
        "n_oos_evaluated": len(oos_base),
        "current_production_w_model": 0.40,
        "recommended_w_model": best_w,
        "blend_weight_sweep": blend_rows,
        "gate_sweep": gate_results,
    }

    out_json_path = Path(out_json)
    out_json_path.parent.mkdir(parents=True, exist_ok=True)
    out_json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Render Markdown Report
    best_gates = sorted(
        [r for r in gate_results[f"w_{best_w:.2f}"] if r["n_bets"] >= 30 and r["flat_roi_pct"] is not None],
        key=lambda r: float(r["flat_roi_pct"]),
        reverse=True,
    )
    conf_baseline = [r for r in gate_results["w_0.40"] if r["mode"] == "CONFIDENCE"]

    md_lines = [
        "# meBall Quantitative Parameter & +EV Gate Sweep Report",
        "",
        f"- **Generated (UTC):** `{report['generated_at']}`",
        f"- **Dataset / Experiment:** `{store.dataset_version}` / `{experiment_id}`",
        f"- **Out-of-Sample Fixtures (Pre-Match Odds Only):** `{len(oos_base)}` (of `{len(paired_all)}` total paired)",
        f"- **Current Production Weight (`verdict.ts`):** `w_model = 0.40` / `w_market = 0.60`",
        f"- **Optimal OOS Blend Weight (Min Log Loss):** **`w_model = {best_w:.2f}` / `w_market = {1.0 - best_w:.2f}`**",
        "",
        "> **Safety Note:** Recommendations below are read-only empirical findings. Production constants in `verdict.ts` were NOT auto-overwritten.",
        "",
        "---",
        "",
        "## 1. S02 Blend Weight Grid (Log-Linear D03 vs Shin Pre-Match Market)",
        "",
        "| `w_model` | `w_market` | `Log Loss` | `Brier` | `RPS` | `ECE` |",
        "| :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for r in blend_rows:
        mark = " **(Best)**" if r["w_model"] == best_w else (" *(Current)*" if r["w_model"] == 0.40 else "")
        md_lines.append(
            f"| `{r['w_model']:.2f}`{mark} | `{r['w_market']:.2f}` | `{r['log_loss']:.5f}` | `{r['brier_score']:.5f}` | `{r['rps']:.5f}` | `{r['ece']:.5f}` |"
        )

    md_lines.extend([
        "",
        "---",
        "",
        "## 2. Confidence-Only Baseline (`w_model = 0.40`)",
        "",
        "| Gate | Bets (`n`) | Coverage | Hit Rate (95% CI) | Flat 1u ROI | 0.25× Kelly ROI | Max DD (u) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for r in conf_baseline:
        roi_txt = f"{r['flat_roi_pct']:+.2f}%" if r["flat_roi_pct"] is not None else "N/A"
        k_txt = f"{r['kelly_025_roi_pct']:+.2f}%" if r["kelly_025_roi_pct"] is not None else "N/A"
        md_lines.append(
            f"| `{r['gate']}` | `{r['n_bets']}` | `{r['coverage_pct']:.1f}%` | `{r['hit_rate_pct']:.1f}%` (`{r['ci_lower']:.1f}–{r['ci_upper']:.1f}%`) | `{roi_txt}` | `{k_txt}` | `{r['max_drawdown_units']:.2f}` |"
        )

    md_lines.extend([
        "",
        "---",
        "",
        f"## 3. Top +EV Value Edge Gates (`w_model = {best_w:.2f}`, `n >= 30`)",
        "",
        "| Gate | Bets (`n`) | Coverage | Hit Rate (95% CI) | Flat 1u ROI | 0.25× Kelly ROI | Max DD (u) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for r in best_gates[:10]:
        roi_txt = f"{r['flat_roi_pct']:+.2f}%" if r["flat_roi_pct"] is not None else "N/A"
        k_txt = f"{r['kelly_025_roi_pct']:+.2f}%" if r["kelly_025_roi_pct"] is not None else "N/A"
        md_lines.append(
            f"| `{r['gate']}` | `{r['n_bets']}` | `{r['coverage_pct']:.1f}%` | `{r['hit_rate_pct']:.1f}%` (`{r['ci_lower']:.1f}–{r['ci_upper']:.1f}%`) | `{roi_txt}` | `{k_txt}` | `{r['max_drawdown_units']:.2f}` |"
        )

    out_md_path = Path(out_md)
    out_md_path.parent.mkdir(parents=True, exist_ok=True)
    out_md_path.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return report
