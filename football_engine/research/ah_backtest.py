"""Chronological Walk-Forward Asian Handicap Backtest & Step 3/4/5 Simulator."""

from __future__ import annotations

import csv
import json
import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

from football_engine.models.dixon_coles import DixonColesModel

LEAGUE_RHO: Dict[str, float] = {
    "E0": -0.05,
    "D1": -0.04,
    "I1": -0.07,
}


@dataclass(frozen=True)
class PinnacleAhMatch:
    match_date: str
    league: str
    home_team: str
    away_team: str
    fthg: int
    ftag: int
    hst: Optional[float]
    ast: Optional[float]
    ah_line: float | None
    pahh: float | None
    paha: float | None
    ahch: Optional[float]
    pcahh: Optional[float]
    pcaha: Optional[float]


def _parse_date_iso(raw: str) -> Optional[str]:
    s = (raw or "").strip()
    if not s:
        return None
    for fmt in ("%d/%m/%Y", "%d/%m/%y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _to_float(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        val = float(s)
        return val if math.isfinite(val) else None
    except ValueError:
        return None


def load_pinnacle_ah_matches(raw_csv_dir: Path, *, require_opening: bool = True) -> List[PinnacleAhMatch]:
    """Load and chronologically sort resolved matches, optionally requiring real Pinnacle AH odds."""
    matches: List[PinnacleAhMatch] = []
    for csv_path in sorted(raw_csv_dir.glob("*.csv")):
        stem = csv_path.stem
        league = stem.split("_")[-1] if "_" in stem else "UNK"
        with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            for row in reader:
                date_iso = _parse_date_iso(row.get("Date", ""))
                home = (row.get("HomeTeam") or "").strip()
                away = (row.get("AwayTeam") or "").strip()
                fthg = _to_float(row.get("FTHG"))
                ftag = _to_float(row.get("FTAG"))
                ah_line = _to_float(row.get("AHh"))
                pahh = _to_float(row.get("PAHH"))
                paha = _to_float(row.get("PAHA"))
                if (
                    not date_iso
                    or not home
                    or not away
                    or fthg is None
                    or ftag is None
                    or (require_opening and (
                        ah_line is None or pahh is None or paha is None or pahh <= 1 or paha <= 1
                    ))
                ):
                    continue
                matches.append(
                    PinnacleAhMatch(
                        match_date=date_iso,
                        league=row.get("Div", league).strip() or league,
                        home_team=home,
                        away_team=away,
                        fthg=int(round(fthg)),
                        ftag=int(round(ftag)),
                        hst=_to_float(row.get("HST")),
                        ast=_to_float(row.get("AST")),
                        ah_line=round(ah_line * 4) / 4 if ah_line is not None else None,
                        pahh=pahh,
                        paha=paha,
                        ahch=_to_float(row.get("AHCh")),
                        pcahh=_to_float(row.get("PCAHH")),
                        pcaha=_to_float(row.get("PCAHA")),
                    )
                )
    matches.sort(key=lambda m: (m.match_date, m.league, m.home_team, m.away_team))
    return matches


def settle_ah_leg(
    goals_for: int,
    goals_against: int,
    line: float,
    odds: float,
) -> Tuple[str, float, float]:
    """Settle a single Asian Handicap leg returning (grade, flat_pnl_u, parlay_mult)."""
    diff = (goals_for - goals_against) + line
    if diff > 0.25 + 1e-9:
        return ("FULL_WIN", odds - 1.0, odds)
    if abs(diff - 0.25) <= 1e-9:
        return ("HALF_WIN", 0.5 * (odds - 1.0), 1.0 + 0.5 * (odds - 1.0))
    if abs(diff) <= 1e-9:
        return ("PUSH", 0.0, 1.0)
    if abs(diff + 0.25) <= 1e-9:
        return ("HALF_LOSS", -0.5, 0.5)
    return ("FULL_LOSS", -1.0, 0.0)


def ah_outcome_probs(matrix: np.ndarray, line: float) -> Dict[str, float]:
    """Compute exact 5-outcome AH probability distribution from a score matrix."""
    p_fw = 0.0
    p_hw = 0.0
    p_push = 0.0
    p_hl = 0.0
    p_fl = 0.0
    rows, cols = matrix.shape
    for x in range(rows):
        for y in range(cols):
            p = float(matrix[x, y])
            diff = (x - y) + line
            if diff > 0.25 + 1e-9:
                p_fw += p
            elif abs(diff - 0.25) <= 1e-9:
                p_hw += p
            elif abs(diff) <= 1e-9:
                p_push += p
            elif abs(diff + 0.25) <= 1e-9:
                p_hl += p
            else:
                p_fl += p
    return {
        "p_fw": p_fw,
        "p_hw": p_hw,
        "p_push": p_push,
        "p_hl": p_hl,
        "p_fl": p_fl,
        "p_non_loss": 1.0 - p_fl,
        "p_win_eff": p_fw + 0.5 * p_hw,
    }


def compute_ah_ev(probs: Dict[str, float], odds: float) -> float:
    """Compute expected 1-unit return for an Asian Handicap leg at decimal odds."""
    return (
        probs["p_fw"] * (odds - 1.0)
        + 0.5 * probs["p_hw"] * (odds - 1.0)
        - 0.5 * probs["p_hl"]
        - probs["p_fl"]
    )


def devig_two_way(odds_a: float, odds_b: float) -> Tuple[float, float]:
    """Proportional two-way de-vigging for Asian Handicap market prices."""
    ia = 1.0 / max(1.01, odds_a)
    ib = 1.0 / max(1.01, odds_b)
    tot = ia + ib
    return (ia / tot, ib / tot)


def _blend_two_way_probs(
    p_model: Dict[str, float],
    mkt_win_prob: float,
    w_model: float,
) -> Dict[str, float]:
    """Anchor model effective win rate toward de-vigged Pinnacle AH price while keeping 5-outcome shape."""
    w_m = max(0.0, min(1.0, w_model))
    # Preserve push mass, scale win/loss split smoothly toward market anchor
    p_push = p_model["p_push"]
    non_push = max(1e-9, 1.0 - p_push)
    model_cond_win = (p_model["p_fw"] + 0.5 * p_model["p_hw"]) / non_push
    blended_cond_win = w_m * model_cond_win + (1.0 - w_m) * mkt_win_prob
    scale_w = blended_cond_win / max(1e-6, model_cond_win) if model_cond_win > 1e-6 else 1.0
    scale_l = (1.0 - blended_cond_win) / max(1e-6, 1.0 - model_cond_win) if (1.0 - model_cond_win) > 1e-6 else 1.0

    p_fw = p_model["p_fw"] * scale_w
    p_hw = p_model["p_hw"] * scale_w
    p_hl = p_model["p_hl"] * scale_l
    p_fl = p_model["p_fl"] * scale_l
    tot = p_fw + p_hw + p_push + p_hl + p_fl
    if tot > 0:
        p_fw, p_hw, p_push_n, p_hl, p_fl = (
            p_fw / tot,
            p_hw / tot,
            p_push / tot,
            p_hl / tot,
            p_fl / tot,
        )
    else:
        p_fw, p_hw, p_push_n, p_hl, p_fl = 0.5, 0.0, 0.0, 0.0, 0.5
    return {
        "p_fw": p_fw,
        "p_hw": p_hw,
        "p_push": p_push_n,
        "p_hl": p_hl,
        "p_fl": p_fl,
        "p_non_loss": 1.0 - p_fl,
        "p_win_eff": p_fw + 0.5 * p_hw,
    }


def _compute_max_drawdown(pnls: Sequence[float]) -> float:
    eq = 0.0
    peak = 0.0
    max_dd = 0.0
    for pnl in pnls:
        eq += pnl
        if eq > peak:
            peak = eq
        dd = peak - eq
        if dd > max_dd:
            max_dd = dd
    return round(max_dd, 3)


def _line_bucket(line: float) -> str:
    abs_l = abs(line)
    if abs_l < 1e-6:
        return "0.0"
    if abs(abs_l - 0.25) < 1e-6:
        return "+/-0.25"
    if abs(abs_l - 0.5) < 1e-6:
        return "+/-0.50"
    if abs(abs_l - 0.75) < 1e-6:
        return "+/-0.75"
    return "+/-1.0+"


def _summarize_records(records: Sequence[Dict[str, Any]], label: str) -> Dict[str, Any]:
    counts = {"FULL_WIN": 0, "HALF_WIN": 0, "PUSH": 0, "HALF_LOSS": 0, "FULL_LOSS": 0}
    pnls: List[float] = []
    clvs: List[float] = []
    for rec in records:
        counts[rec["grade"]] += 1
        pnls.append(rec["pnl"])
        if rec.get("clv_pct") is not None:
            clvs.append(rec["clv_pct"])
    n = len(records)
    non_push = n - counts["PUSH"]
    non_loss = n - counts["FULL_LOSS"]
    eff_wins = counts["FULL_WIN"] + 0.5 * counts["HALF_WIN"]
    return {
        "strategy": label,
        "n": n,
        "counts": counts,
        "non_loss_rate_pct": round((non_loss / n) * 100.0, 2) if n > 0 else 0.0,
        "effective_win_rate_pct": round((eff_wins / non_push) * 100.0, 2) if non_push > 0 else 0.0,
        "total_pnl_u": round(sum(pnls), 2),
        "flat_roi_pct": round((sum(pnls) / n) * 100.0, 2) if n > 0 else 0.0,
        "avg_clv_pct": round(sum(clvs) / len(clvs), 2) if clvs else None,
        "max_dd_u": _compute_max_drawdown(pnls),
    }


def simulate_daily_ah_steps(
    candidates: Sequence[Dict[str, Any]],
    min_non_loss: float = 0.58,
) -> Dict[str, Any]:
    """Simulate daily Step 3, 4, and 5 Handicap-only parlay tickets chronologically."""
    by_date: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in candidates:
        if c["probs"]["p_non_loss"] >= min_non_loss:
            by_date[c["match_date"]].append(c)

    all_dates = sorted({c["match_date"] for c in candidates})
    results: Dict[str, Any] = {}
    for k in (3, 4, 5):
        tickets_played = 0
        days_abstained = 0
        survived = 0
        profitable = 0
        pnls: List[float] = []
        mults: List[float] = []

        for d in all_dates:
            pool = by_date.get(d, [])
            if len(pool) < k:
                days_abstained += 1
                continue
            ranked = sorted(pool, key=lambda x: x["step_score"], reverse=True)[:k]
            ticket_mult = 1.0
            for leg in ranked:
                ticket_mult *= leg["parlay_mult"]
            pnl = ticket_mult - 1.0
            tickets_played += 1
            if ticket_mult > 0.0:
                survived += 1
            if ticket_mult > 1.0 + 1e-9:
                profitable += 1
            pnls.append(pnl)
            mults.append(ticket_mult)

        results[f"step_{k}"] = {
            "legs": k,
            "min_non_loss_gate": min_non_loss,
            "tickets_played": tickets_played,
            "days_abstained": days_abstained,
            "survived_pct": round((survived / tickets_played) * 100.0, 2) if tickets_played else 0.0,
            "profitable_pct": round((profitable / tickets_played) * 100.0, 2) if tickets_played else 0.0,
            "avg_multiplier": round(sum(mults) / tickets_played, 3) if tickets_played else 0.0,
            "total_pnl_u": round(sum(pnls), 2),
            "flat_roi_pct": round((sum(pnls) / tickets_played) * 100.0, 2) if tickets_played else 0.0,
            "max_dd_u": _compute_max_drawdown(pnls),
        }
    return results


class AhModelState:
    """Online Elo, goal and form state shared by chronological AH experiments."""

    def __init__(self) -> None:
        self.elo: Dict[str, float] = defaultdict(lambda: 1500.0)
        self.att: Dict[str, float] = defaultdict(lambda: 1.0)
        self.defense: Dict[str, float] = defaultdict(lambda: 1.0)
        self.home_gd_ema: Dict[str, float] = defaultdict(float)
        self.away_gd_ema: Dict[str, float] = defaultdict(float)
        self.sot_diff_ema: Dict[str, float] = defaultdict(float)
        self.league_avg_h: Dict[str, float] = defaultdict(lambda: 1.52)
        self.league_avg_a: Dict[str, float] = defaultdict(lambda: 1.21)

    def lambdas(self, m: PinnacleAhMatch) -> tuple[float, float, float, float]:
        h_elo = self.elo[m.home_team]
        a_elo = self.elo[m.away_team]
        elo_diff = (h_elo + 55.0) - a_elo
        elo_scale = math.exp(max(-0.6, min(0.6, elo_diff / 950.0)))

        base_h = self.league_avg_h[m.league]
        base_a = self.league_avg_a[m.league]

        lam_h_m1 = max(0.25, min(4.2, base_h * self.att[m.home_team] * self.defense[m.away_team] * elo_scale))
        lam_a_m1 = max(0.25, min(4.2, base_a * self.att[m.away_team] * self.defense[m.home_team] / elo_scale))

        # M2: Add venue-split Goal-Diff & SoT form residual
        form_adj = 0.06 * (self.home_gd_ema[m.home_team] - self.away_gd_ema[m.away_team]) + 0.025 * (
            self.sot_diff_ema[m.home_team] - self.sot_diff_ema[m.away_team]
        )
        form_scale = math.exp(max(-0.28, min(0.28, form_adj)))
        lam_h_m2 = max(0.25, min(4.2, lam_h_m1 * form_scale))
        lam_a_m2 = max(0.25, min(4.2, lam_a_m1 / form_scale))

        return lam_h_m1, lam_a_m1, lam_h_m2, lam_a_m2

    def observe(self, m: PinnacleAhMatch) -> None:
        h_elo = self.elo[m.home_team]
        a_elo = self.elo[m.away_team]
        exp_h = 1.0 / (1.0 + 10.0 ** ((a_elo - (h_elo + 55.0)) / 400.0))
        act_h = 1.0 if m.fthg > m.ftag else (0.5 if m.fthg == m.ftag else 0.0)
        mov = math.log1p(abs(m.fthg - m.ftag)) + 1.0
        delta = 22.0 * mov * (act_h - exp_h)
        self.elo[m.home_team] = h_elo + delta
        self.elo[m.away_team] = a_elo - delta

        alpha_g = 0.08
        bh = self.league_avg_h[m.league]
        ba = self.league_avg_a[m.league]
        self.league_avg_h[m.league] = (1 - 0.02) * bh + 0.02 * m.fthg
        self.league_avg_a[m.league] = (1 - 0.02) * ba + 0.02 * m.ftag

        self.att[m.home_team] = max(0.35, min(2.6, (1 - alpha_g) * self.att[m.home_team] + alpha_g * (m.fthg / max(0.5, bh))))
        self.defense[m.away_team] = max(0.35, min(2.6, (1 - alpha_g) * self.defense[m.away_team] + alpha_g * (m.fthg / max(0.5, bh))))
        self.att[m.away_team] = max(0.35, min(2.6, (1 - alpha_g) * self.att[m.away_team] + alpha_g * (m.ftag / max(0.5, ba))))
        self.defense[m.home_team] = max(0.35, min(2.6, (1 - alpha_g) * self.defense[m.home_team] + alpha_g * (m.ftag / max(0.5, ba))))

        gd = m.fthg - m.ftag
        self.home_gd_ema[m.home_team] = 0.85 * self.home_gd_ema[m.home_team] + 0.15 * gd
        self.away_gd_ema[m.away_team] = 0.85 * self.away_gd_ema[m.away_team] + 0.15 * (-gd)
        if m.hst is not None and m.ast is not None:
            sot_diff = m.hst - m.ast
            self.sot_diff_ema[m.home_team] = 0.85 * self.sot_diff_ema[m.home_team] + 0.15 * sot_diff
            self.sot_diff_ema[m.away_team] = 0.85 * self.sot_diff_ema[m.away_team] + 0.15 * (-sot_diff)

def run_ah_backtest(
    raw_csv_dir: Path = Path("data/raw/football_data_uk/raw_csv"),
    warmup_matches: int = 900,
) -> Dict[str, Any]:
    """Run leak-free walk-forward Asian Handicap backtest and Step 3/4/5 simulation."""
    matches = load_pinnacle_ah_matches(raw_csv_dir)
    dc = DixonColesModel(max_goals=8)

    state = AhModelState()

    strategy_records: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    by_line_records: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    by_league_records: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    step_candidates: List[Dict[str, Any]] = []

    for idx, m in enumerate(matches):
        # 1. Predict strictly BEFORE updating state (zero leakage)
        if idx >= warmup_matches and m.ah_line is not None and m.pahh is not None and m.paha is not None:
            lam_h_m1, lam_a_m1, lam_h_m2, lam_a_m2 = state.lambdas(m)
            rho = LEAGUE_RHO.get(m.league, -0.05)
            mat_m1 = dc.generate_score_matrix(lam_h_m1, lam_a_m1, rho=rho)
            mat_m2 = dc.generate_score_matrix(lam_h_m2, lam_a_m2, rho=rho)

            mkt_h, mkt_a = devig_two_way(m.pahh, m.paha)

            # Evaluate M1_DC_ELO (pick higher effective win probability side)
            p_m1_h = ah_outcome_probs(mat_m1, m.ah_line)
            p_m1_a = ah_outcome_probs(mat_m1.T, -m.ah_line)
            if p_m1_h["p_win_eff"] >= p_m1_a["p_win_eff"]:
                m1_side, m1_line, m1_odds, m1_probs = "HOME", m.ah_line, m.pahh, p_m1_h
                m1_gf, m1_ga = m.fthg, m.ftag
                m1_close = m.pcahh if m.ahch == m.ah_line else None
            else:
                m1_side, m1_line, m1_odds, m1_probs = "AWAY", -m.ah_line, m.paha, p_m1_a
                m1_gf, m1_ga = m.ftag, m.fthg
                m1_close = m.pcaha if m.ahch == m.ah_line else None
            g1, pnl1, _ = settle_ah_leg(m1_gf, m1_ga, m1_line, m1_odds)
            clv1 = ((m1_odds / m1_close) - 1.0) * 100.0 if m1_close and m1_close > 1.0 else None
            strategy_records["M1_DC_ELO_ALL"].append({"grade": g1, "pnl": pnl1, "clv_pct": clv1})

            # Evaluate M2_DC_FORM_SOT
            p_m2_h = ah_outcome_probs(mat_m2, m.ah_line)
            p_m2_a = ah_outcome_probs(mat_m2.T, -m.ah_line)
            if p_m2_h["p_win_eff"] >= p_m2_a["p_win_eff"]:
                m2_odds, m2_line, m2_probs, m2_gf, m2_ga = m.pahh, m.ah_line, p_m2_h, m.fthg, m.ftag
                m2_close = m.pcahh if m.ahch == m.ah_line else None
            else:
                m2_odds, m2_line, m2_probs, m2_gf, m2_ga = m.paha, -m.ah_line, p_m2_a, m.ftag, m.fthg
                m2_close = m.pcaha if m.ahch == m.ah_line else None
            g2, pnl2, _ = settle_ah_leg(m2_gf, m2_ga, m2_line, m2_odds)
            clv2 = ((m2_odds / m2_close) - 1.0) * 100.0 if m2_close and m2_close > 1.0 else None
            strategy_records["M2_DC_FORM_SOT_ALL"].append({"grade": g2, "pnl": pnl2, "clv_pct": clv2})

            # Evaluate M3_AH_ANCHORED across w_model = 0.15, 0.25, 0.35
            for w_m in (0.15, 0.25, 0.35):
                b_h = _blend_two_way_probs(p_m2_h, mkt_h, w_m)
                b_a = _blend_two_way_probs(p_m2_a, mkt_a, w_m)
                ev_h = compute_ah_ev(b_h, m.pahh)
                ev_a = compute_ah_ev(b_a, m.paha)
                pick_home = ev_h >= ev_a
                b_probs = b_h if pick_home else b_a
                b_ev = ev_h if pick_home else ev_a
                b_line = m.ah_line if pick_home else -m.ah_line
                b_odds = m.pahh if pick_home else m.paha
                b_gf, b_ga = (m.fthg, m.ftag) if pick_home else (m.ftag, m.fthg)
                b_close = (m.pcahh if pick_home else m.pcaha) if m.ahch == m.ah_line else None
                gb, pnlb, multb = settle_ah_leg(b_gf, b_ga, b_line, b_odds)
                clvb = ((b_odds / b_close) - 1.0) * 100.0 if b_close and b_close > 1.0 else None
                rec = {"grade": gb, "pnl": pnlb, "clv_pct": clvb}
                strategy_records[f"M3_AH_ANCHORED_w{int(w_m*100)}_ALL"].append(rec)

                if w_m == 0.25:
                    if b_ev >= 0.01:
                        strategy_records["M4_ANCHOR_w25_EV_GE_1PCT"].append(rec)
                    if b_probs["p_non_loss"] >= 0.62 and b_probs["p_win_eff"] >= 0.51:
                        strategy_records["M4_ANCHOR_w25_SAFE_NONLOSS62"].append(rec)
                        by_line_records[_line_bucket(b_line)].append(rec)
                        by_league_records[m.league].append(rec)
                    if abs(abs(b_line) % 0.5 - 0.25) < 1e-6 and b_probs["p_non_loss"] >= 0.58:
                        strategy_records["M4_QUARTER_LINE_ONLY"].append(rec)

                    ev_clamped = max(-0.05, min(0.15, b_ev))
                    step_score = (
                        0.45 * b_probs["p_non_loss"]
                        + 0.35 * b_probs["p_win_eff"]
                        + 0.20 * ((ev_clamped + 0.05) / 0.20)
                    )
                    step_candidates.append(
                        {
                            "match_date": m.match_date,
                            "probs": b_probs,
                            "step_score": step_score,
                            "parlay_mult": multb,
                        }
                    )

        # 2. Online state update AFTER prediction
        state.observe(m)

    strategies = [_summarize_records(recs, name) for name, recs in strategy_records.items()]
    line_breakdown = [_summarize_records(recs, bucket) for bucket, recs in sorted(by_line_records.items())]
    league_breakdown = [_summarize_records(recs, lg) for lg, recs in sorted(by_league_records.items())]
    step_sim_58 = simulate_daily_ah_steps(step_candidates, min_non_loss=0.58)
    step_sim_62 = simulate_daily_ah_steps(step_candidates, min_non_loss=0.62)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_pinnacle_ah_matches": len(matches),
        "warmup_matches": warmup_matches,
        "oos_matches": max(0, len(matches) - warmup_matches),
        "strategies": strategies,
        "line_breakdown_safe62": line_breakdown,
        "league_breakdown_safe62": league_breakdown,
        "step_simulation_min_non_loss_58": step_sim_58,
        "step_simulation_min_non_loss_62": step_sim_62,
    }


def write_ah_reports(report: Dict[str, Any]) -> None:
    out_json = Path("data/experiments/ah_backtest_report.json")
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(report, indent=2), encoding="utf-8")

    lines: List[str] = [
        "# meBall Asian Handicap (AHh) & Step 3/4/5 Walk-Forward Report",
        "",
        f"- **Generated (UTC):** `{report['generated_at']}`",
        f"- **Total Pinnacle AH Matches:** `{report['total_pinnacle_ah_matches']}` (`E0`, `D1`, `I1` · `2019/20–2024/25`)",
        f"- **Warmup / Out-of-Sample:** `{report['warmup_matches']}` warmup / **`{report['oos_matches']}` OOS matches**",
        "",
        "---",
        "",
        "## 1. Strategy Comparison (5-Outcome Exact Pinnacle AH Settlement)",
        "",
        "| Strategy | `n` | `FW / HW / P / HL / FL` | Non-Loss % | Eff. Win % | Flat ROI | CLV % | Max DD (u) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ]
    for s in report["strategies"]:
        c = s["counts"]
        dist = f"{c['FULL_WIN']}/{c['HALF_WIN']}/{c['PUSH']}/{c['HALF_LOSS']}/{c['FULL_LOSS']}"
        clv = f"{s['avg_clv_pct']:+.2f}%" if s["avg_clv_pct"] is not None else "—"
        lines.append(
            f"| `{s['strategy']}` | `{s['n']}` | `{dist}` | `{s['non_loss_rate_pct']}%` | `{s['effective_win_rate_pct']}%` | `{s['flat_roi_pct']:+.2f}%` | `{clv}` | `{s['max_dd_u']}` |"
        )

    lines.extend([
        "",
        "---",
        "",
        "## 2. Daily Handicap Step 3 / 4 / 5 Walk-Forward Simulation",
        "",
        "### Gate A: `p_non_loss >= 58%`",
        "| Step Tier | Tickets Played | Days Abstained | Ticket Survival % | Profitable % | Avg Mult | Flat ROI | Max DD (u) |",
        "| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for key in ("step_3", "step_4", "step_5"):
        st = report["step_simulation_min_non_loss_58"][key]
        lines.append(
            f"| `Step {st['legs']}` | `{st['tickets_played']}` | `{st['days_abstained']}` | `{st['survived_pct']}%` | `{st['profitable_pct']}%` | `{st['avg_multiplier']}x` | `{st['flat_roi_pct']:+.2f}%` | `{st['max_dd_u']}` |"
        )

    lines.extend([
        "",
        "### Gate B: `p_non_loss >= 62%` (Strict Safe Core)",
        "| Step Tier | Tickets Played | Days Abstained | Ticket Survival % | Profitable % | Avg Mult | Flat ROI | Max DD (u) |",
        "| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    ])
    for key in ("step_3", "step_4", "step_5"):
        st = report["step_simulation_min_non_loss_62"][key]
        lines.append(
            f"| `Step {st['legs']}` | `{st['tickets_played']}` | `{st['days_abstained']}` | `{st['survived_pct']}%` | `{st['profitable_pct']}%` | `{st['avg_multiplier']}x` | `{st['flat_roi_pct']:+.2f}%` | `{st['max_dd_u']}` |"
        )

    Path("docs/AH_EXPERIMENT_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    rep = run_ah_backtest()
    write_ah_reports(rep)
    print(f"Wrote AH report: total={rep['total_pinnacle_ah_matches']}, oos={rep['oos_matches']}")
