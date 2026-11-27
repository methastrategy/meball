"""Tests for quantitative evaluation metrics."""

import math
import pytest
from football_engine.evaluation.metrics import (
    calculate_multiclass_brier_score,
    calculate_ranked_probability_score,
    calculate_log_loss,
    calculate_expected_calibration_error,
)


def test_brier_score_ordering():
    # Accurate predictions should have much lower Brier score than inaccurate ones
    perfect_preds = [(0.90, 0.08, 0.02), (0.05, 0.10, 0.85)]
    perfect_outcomes = [0, 2]
    bs_good = calculate_multiclass_brier_score(perfect_preds, perfect_outcomes)

    wrong_preds = [(0.05, 0.10, 0.85), (0.90, 0.08, 0.02)]
    bs_bad = calculate_multiclass_brier_score(wrong_preds, perfect_outcomes)

    assert bs_good < bs_bad
    assert bs_good < 0.10
    assert bs_bad > 1.20


def test_ranked_probability_score():
    preds = [(0.60, 0.30, 0.10), (0.20, 0.30, 0.50)]
    outcomes = [0, 2]
    rps = calculate_ranked_probability_score(preds, outcomes)
    assert 0.0 <= rps <= 1.0


def test_log_loss():
    preds = [(0.70, 0.20, 0.10), (0.15, 0.25, 0.60)]
    outcomes = [0, 2]
    ll = calculate_log_loss(preds, outcomes)
    assert ll > 0.0
    # Expected log loss around ~0.43
    assert math.isclose(ll, (-math.log(0.70) - math.log(0.60)) / 2.0, abs_tol=1e-3)


def test_expected_calibration_error():
    # Perfectly calibrated predictions: confidence = accuracy
    probs = [0.80] * 80 + [0.20] * 20
    actual = [1] * 64 + [0] * 16 + [1] * 4 + [0] * 16
    ece = calculate_expected_calibration_error(probs, actual, num_bins=5)
    assert 0.0 <= ece <= 0.10
