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

    probs_1x2 = Probabilities1X2(
        home_win=round(p_home, 4),
        draw=round(p_draw, 4),
        away_win=round(1.0 - round(p_home, 4) - round(p_draw, 4), 4),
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

    derivatives = DerivativeMarkets(
        over_1_5=round(float(over_1_5), 4),
        under_1_5=round(float(1.0 - over_1_5), 4),
        over_2_5=round(float(over_2_5), 4),
        under_2_5=round(float(1.0 - over_2_5), 4),
        over_3_5=round(float(over_3_5), 4),
        under_3_5=round(float(1.0 - over_3_5), 4),
        btts_yes=round(float(btts_yes), 4),
        btts_no=round(float(1.0 - btts_yes), 4),
        home_clean_sheet=round(home_clean_sheet, 4),
        away_clean_sheet=round(away_clean_sheet, 4),
    )

    return (probs_1x2, exp_goals, top_scores, derivatives)
