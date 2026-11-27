"""Derivation of coherent outcome probabilities directly from joint score distribution."""

from __future__ import annotations
from typing import List, Tuple
import numpy as np
from football_engine.contracts.models import (
    DerivativeMarkets,
    ExpectedGoals,
    Probabilities1X2,
    ScoreProbability,
)


def derive_outcomes_from_matrix(
    score_matrix: np.ndarray,
    top_n_scores: int = 5,
) -> Tuple[Probabilities1X2, ExpectedGoals, List[ScoreProbability], DerivativeMarkets]:
    """
    Derives 1X2, expected goals, top ranked scores, and derivative markets
    directly from joint probability matrix M[x, y].
    Guarantees mathematical coherence across all derived markets.
    """
    grid_size = score_matrix.shape[0]

    # 1X2 derivation
    p_home = float(np.sum(np.tril(score_matrix, -1)))
    p_draw = float(np.sum(np.diag(score_matrix)))
    p_away = float(np.sum(np.triu(score_matrix, 1)))

    # Guarantee exact normalization
    total_1x2 = p_home + p_draw + p_away
    if total_1x2 > 0:
        p_home /= total_1x2
        p_draw /= total_1x2
        p_away /= total_1x2
    else:
        p_home, p_draw, p_away = 1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0

    rh = round(p_home, 4)
    rd = round(p_draw, 4)
    ra = round(p_away, 4)

    # Adjust rounding residual to the dominant outcome to avoid negative values or sum discrepancies
    discrepancy = round(1.0 - (rh + rd + ra), 4)
    if discrepancy != 0:
        if rh >= rd and rh >= ra:
            rh = round(rh + discrepancy, 4)
        elif rd >= rh and rd >= ra:
            rd = round(rd + discrepancy, 4)
        else:
            ra = round(ra + discrepancy, 4)

    # Invariant clamp
    rh = max(0.0, min(1.0, rh))
    rd = max(0.0, min(1.0, rd))
    ra = max(0.0, min(1.0, ra))

    probs_1x2 = Probabilities1X2(
        home_win=rh,
        draw=rd,
        away_win=ra,
    )

    # Expected Goals: sum_x x * P(x)
    marginal_h = np.sum(score_matrix, axis=1)
    marginal_a = np.sum(score_matrix, axis=0)

    goals_vec = np.arange(grid_size)
    xg_home = float(np.sum(goals_vec * marginal_h))
    xg_away = float(np.sum(goals_vec * marginal_a))

    exp_goals = ExpectedGoals(
        home=round(xg_home, 2),
        away=round(xg_away, 2),
        goal_difference=round(xg_home - xg_away, 2),
    )

    # Top Exact Scores
    flat_indices = np.argsort(score_matrix.ravel())[::-1]
    top_scores: List[ScoreProbability] = []
    for idx in flat_indices[:top_n_scores]:
        x = int(idx // grid_size)
        y = int(idx % grid_size)
        prob = float(score_matrix[x, y])
        top_scores.append(
            ScoreProbability(
                score=f"{x}-{y}",
                home_goals=x,
                away_goals=y,
                probability=round(prob, 4),
            )
        )

    # Over / Under totals
    over_1_5, over_2_5, over_3_5 = 0.0, 0.0, 0.0
    btts_yes = 0.0

    for x in range(grid_size):
        for y in range(grid_size):
            p = score_matrix[x, y]
            tot = x + y
            if tot > 1:
                over_1_5 += p
            if tot > 2:
                over_2_5 += p
            if tot > 3:
                over_3_5 += p
            if x >= 1 and y >= 1:
                btts_yes += p

    home_clean_sheet = float(np.sum(score_matrix[:, 0]))
    away_clean_sheet = float(np.sum(score_matrix[0, :]))

    # Safe rounding and normalization for paired derivative markets
    def _clamp_pair(prob: float) -> Tuple[float, float]:
        p = max(0.0, min(1.0, float(prob)))
        p_round = round(p, 4)
        comp_round = round(1.0 - p_round, 4)
        comp_round = max(0.0, min(1.0, comp_round))
        return p_round, comp_round

    o15, u15 = _clamp_pair(over_1_5)
    o25, u25 = _clamp_pair(over_2_5)
    o35, u35 = _clamp_pair(over_3_5)
    btts_y, btts_n = _clamp_pair(btts_yes)

    derivatives = DerivativeMarkets(
        over_1_5=o15,
        under_1_5=u15,
        over_2_5=o25,
        under_2_5=u25,
        over_3_5=o35,
        under_3_5=u35,
        btts_yes=btts_y,
        btts_no=btts_n,
        home_clean_sheet=round(max(0.0, min(1.0, home_clean_sheet)), 4),
        away_clean_sheet=round(max(0.0, min(1.0, away_clean_sheet)), 4),
    )

    return (probs_1x2, exp_goals, top_scores, derivatives)
