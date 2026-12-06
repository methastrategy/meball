"""Asian Handicap Index (AHI) settlement & probability derivation from joint score matrix."""

from __future__ import annotations

from typing import List, Literal, Optional, Sequence

import numpy as np

from football_engine.research.contracts import AHISettlementRow, LineOrigin

AHI_QUARTER_LINES: List[float] = [round(-2.0 + 0.25 * i, 2) for i in range(17)]
AHISettlementCode = Literal["FW", "HW", "P", "HL", "FL", "VOID"]


def classify_ahi_outcome(
    home_goals: int,
    away_goals: int,
    line: float,
    is_cancelled: bool = False,
) -> tuple[AHISettlementCode, float]:
    """Classify a single regulation score against a signed home AHI line.

    Separates VOID (cancelled/abandoned fixture) from P (push).
    """
    if is_cancelled:
        return ("VOID", 0.0)

    diff = float(home_goals - away_goals) + float(line)
    if diff > 0.25 + 1e-12:
        return ("FW", 1.0)
    if abs(diff - 0.25) <= 1e-12:
        return ("HW", 0.5)
    if abs(diff) <= 1e-12:
        return ("P", 0.0)
    if abs(diff + 0.25) <= 1e-12:
        return ("HL", -0.5)
    return ("FL", -1.0)


def compute_ahi_row(
    score_matrix: np.ndarray | Sequence[Sequence[float]],
    line: float,
    line_origin: LineOrigin = "SYNTHETIC_PROXY",
) -> AHISettlementRow:
    """Compute AHI settlement probabilities for a signed home line from joint score matrix."""
    mat = np.asarray(score_matrix, dtype=np.float64)
    if mat.ndim != 2 or mat.shape[0] != mat.shape[1]:
        raise ValueError(f"score_matrix must be square 2D array, got {mat.shape}")

    p_fw = 0.0
    p_hw = 0.0
    p_p = 0.0
    p_hl = 0.0
    p_fl = 0.0

    rows, cols = mat.shape
    for x in range(rows):
        for y in range(cols):
            prob = float(mat[x, y])
            if prob <= 0.0:
                continue
            code, _ = classify_ahi_outcome(x, y, line)
            if code == "FW":
                p_fw += prob
            elif code == "HW":
                p_hw += prob
            elif code == "P":
                p_p += prob
            elif code == "HL":
                p_hl += prob
            elif code == "FL":
                p_fl += prob

    expected_return = p_fw + 0.5 * p_hw - 0.5 * p_hl - p_fl
    win_prob = p_fw + 0.5 * p_hw
    lose_prob = p_fl + 0.5 * p_hl
    fair_odds: Optional[float] = round(1.0 + (lose_prob / win_prob), 4) if win_prob > 1e-6 else None

    return AHISettlementRow(
        line=round(float(line), 2),
        line_origin=line_origin,
        p_full_win=float(p_fw),
        p_half_win=float(p_hw),
        p_push=float(p_p),
        p_half_loss=float(p_hl),
        p_full_loss=float(p_fl),
        p_void=0.0,
        expected_return=float(expected_return),
        win_prob=float(win_prob),
        lose_prob=float(lose_prob),
        fair_decimal_odds=fair_odds,
    )


def compute_ahi_ev(row: AHISettlementRow, market_decimal_odds: float) -> float:
    """Return expected value in percentage points for a given market decimal odds."""
    if market_decimal_odds <= 1.0:
        raise ValueError(f"market_decimal_odds must be > 1.0, got {market_decimal_odds}")
    ev = (market_decimal_odds - 1.0) * row.win_prob - row.lose_prob
    return round(ev * 100.0, 2)


def find_fair_ahi_line(ahi_table: Sequence[AHISettlementRow]) -> Optional[float]:
    """Return the signed quarter-line whose expected_return is closest to zero."""
    if not ahi_table:
        return None
    best = min(ahi_table, key=lambda r: (abs(r.expected_return), abs(r.line)))
    return best.line


def settle_ahi_bet(
    home_goals: int,
    away_goals: int,
    line: float,
    decimal_odds: float,
    is_cancelled: bool = False,
) -> float:
    """Return exact net profit/loss in stake units for 1 unit wagered on home AHI line."""
    code, _ = classify_ahi_outcome(home_goals, away_goals, line, is_cancelled=is_cancelled)
    if code == "FW":
        return float(decimal_odds - 1.0)
    if code == "HW":
        return 0.5 * float(decimal_odds - 1.0)
    if code in ("P", "VOID"):
        return 0.0
    if code == "HL":
        return -0.5
    return -1.0


def compute_ahi_table(
    score_matrix: np.ndarray | Sequence[Sequence[float]],
    lines: Sequence[float] = AHI_QUARTER_LINES,
    line_origin: LineOrigin = "SYNTHETIC_PROXY",
) -> List[AHISettlementRow]:
    """Compute the full AHI table across quarter-lines [-2.0, ..., +2.0]."""
    return [compute_ahi_row(score_matrix, line, line_origin=line_origin) for line in lines]
