"""Tests for M4 Dixon & Coles (1997) bivariate score distribution model."""

import pytest
import numpy as np
from football_engine.models.dixon_coles import DixonColesModel


def test_dixon_coles_tau_calculation():
    # Test tau formulas
    tau_00 = DixonColesModel.calculate_tau(0, 0, lambda_home=1.5, lambda_away=1.2, rho=-0.05)
    assert tau_00 == 1.0 - (1.5 * 1.2 * -0.05)

    tau_01 = DixonColesModel.calculate_tau(0, 1, lambda_home=1.5, lambda_away=1.2, rho=-0.05)
    assert tau_01 == 1.0 + (1.5 * -0.05)

    tau_10 = DixonColesModel.calculate_tau(1, 0, lambda_home=1.5, lambda_away=1.2, rho=-0.05)
    assert tau_10 == 1.0 + (1.2 * -0.05)

    tau_11 = DixonColesModel.calculate_tau(1, 1, lambda_home=1.5, lambda_away=1.2, rho=-0.05)
    assert tau_11 == 1.0 - (-0.05)

    # General scores should have tau = 1.0
    assert DixonColesModel.calculate_tau(2, 1, 1.5, 1.2, -0.05) == 1.0
    assert DixonColesModel.calculate_tau(3, 0, 1.5, 1.2, -0.05) == 1.0


def test_score_matrix_invariants():
    model = DixonColesModel(max_goals=8)
    matrix = model.generate_score_matrix(lambda_home=1.65, lambda_away=1.10, rho=-0.05)

    # Invariant 1: Non-negativity
    assert np.all(matrix >= 0.0)

    # Invariant 2: Total probability sums strictly to 1.0 within tolerance
    total_prob = np.sum(matrix)
    assert np.isclose(total_prob, 1.0, atol=1e-5)

    # Invariant 3: Expected dimensions
    assert matrix.shape == (9, 9)


def test_invalid_lambda_raises():
    model = DixonColesModel(max_goals=8)
    with pytest.raises(ValueError):
        model.generate_score_matrix(lambda_home=-1.0, lambda_away=1.0)
    with pytest.raises(ValueError):
        model.generate_score_matrix(lambda_home=1.0, lambda_away=0.0)
