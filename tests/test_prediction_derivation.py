"""Tests for deriving coherent market outcomes directly from joint probability matrix."""

import math
import numpy as np
import pytest
from football_engine.models.dixon_coles import DixonColesModel
from football_engine.models.prediction_derivation import derive_outcomes_from_matrix


def test_outcome_derivations_and_market_coherence():
    dc = DixonColesModel(max_goals=8)
    matrix = dc.generate_score_matrix(lambda_home=1.80, lambda_away=1.05, rho=-0.04)

    probs_1x2, exp_goals, top_scores, derivatives = derive_outcomes_from_matrix(matrix, top_n_scores=5)

    # 1X2 Probabilities sum to 1.0
    sum_1x2 = probs_1x2.home_win + probs_1x2.draw + probs_1x2.away_win
    assert math.isclose(sum_1x2, 1.0, abs_tol=1e-3)

    # Expected goals are positive and close to input lambdas
    assert math.isclose(exp_goals.home, 1.80, abs_tol=0.15)
    assert math.isclose(exp_goals.away, 1.05, abs_tol=0.15)

    # Top scores list
    assert len(top_scores) == 5
    # Should be sorted descending by probability
    for i in range(len(top_scores) - 1):
        assert top_scores[i].probability >= top_scores[i + 1].probability

    # Derivative market totals
    assert math.isclose(derivatives.over_1_5 + derivatives.under_1_5, 1.0, abs_tol=1e-3)
    assert math.isclose(derivatives.over_2_5 + derivatives.under_2_5, 1.0, abs_tol=1e-3)
    assert math.isclose(derivatives.over_3_5 + derivatives.under_3_5, 1.0, abs_tol=1e-3)
    assert math.isclose(derivatives.btts_yes + derivatives.btts_no, 1.0, abs_tol=1e-3)

    # Clean sheet bounds
    assert 0.0 <= derivatives.home_clean_sheet <= 1.0
    assert 0.0 <= derivatives.away_clean_sheet <= 1.0
