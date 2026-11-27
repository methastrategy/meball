"""Quantitative evaluation metrics: Brier score, RPS, Log Loss, and Expected Calibration Error."""

from __future__ import annotations
import math
from typing import Dict, List, Tuple
import numpy as np


def calculate_multiclass_brier_score(
    predictions: List[Tuple[float, float, float]],
    actual_outcomes: List[int],  # 0: Home Win, 1: Draw, 2: Away Win
) -> float:
    """
    Multiclass Brier Score:
    BS = (1 / N) * sum_i sum_c (p_ic - y_ic)^2
    Range [0, 2]. Lower is better.
    """
    if not predictions or len(predictions) != len(actual_outcomes):
        raise ValueError("Predictions and actual outcomes must have identical non-empty length")

    n = len(predictions)
    total_squared_error = 0.0

    for probs, actual in zip(predictions, actual_outcomes):
        if actual not in (0, 1, 2):
            raise ValueError(f"Actual outcome must be 0 (Home), 1 (Draw), or 2 (Away), got {actual}")
        if len(probs) != 3:
            raise ValueError(f"Prediction tuple must have length 3, got {len(probs)}")
        y_vec = [1.0 if actual == c else 0.0 for c in range(3)]
        for c in range(3):
            diff = probs[c] - y_vec[c]
            total_squared_error += diff * diff

    return float(total_squared_error / n)


def calculate_ranked_probability_score(
    predictions: List[Tuple[float, float, float]],
    actual_outcomes: List[int],  # 0: Home Win, 1: Draw, 2: Away Win
) -> float:
    """
    Ranked Probability Score (RPS) for 3-category ordinal football results:
    RPS = (1 / (K - 1)) * sum_m (sum_{k=1}^m p_k - sum_{k=1}^m y_k)^2
    For K=3:
    RPS = 0.5 * [ (p1 - y1)^2 + ((p1 + p2) - (y1 + y2))^2 ]
    """
    if not predictions or len(predictions) != len(actual_outcomes):
        raise ValueError("Predictions and actual outcomes must have identical non-empty length")

    n = len(predictions)
    total_rps = 0.0

    for probs, actual in zip(predictions, actual_outcomes):
        if actual not in (0, 1, 2):
            raise ValueError(f"Actual outcome must be 0 (Home), 1 (Draw), or 2 (Away), got {actual}")
        if len(probs) != 3:
            raise ValueError(f"Prediction tuple must have length 3, got {len(probs)}")
        y_vec = [1.0 if actual == c else 0.0 for c in range(3)]
        p1, p2, _ = probs
        y1, y2, _ = y_vec

        term1 = (p1 - y1) ** 2
        term2 = ((p1 + p2) - (y1 + y2)) ** 2
        total_rps += 0.5 * (term1 + term2)

    return float(total_rps / n)


def calculate_log_loss(
    predictions: List[Tuple[float, float, float]],
    actual_outcomes: List[int],
    epsilon: float = 1e-15,
) -> float:
    """
    Multiclass cross-entropy / log loss:
    LL = - (1 / N) * sum_i log(p_{i, actual})
    """
    if not predictions or len(predictions) != len(actual_outcomes):
        raise ValueError("Predictions and actual outcomes must have identical non-empty length")

    n = len(predictions)
    total_ll = 0.0

    for probs, actual in zip(predictions, actual_outcomes):
        if actual not in (0, 1, 2):
            raise ValueError(f"Actual outcome must be 0 (Home), 1 (Draw), or 2 (Away), got {actual}")
        if len(probs) != 3:
            raise ValueError(f"Prediction tuple must have length 3, got {len(probs)}")
        prob = np.clip(probs[actual], epsilon, 1.0 - epsilon)
        total_ll += -math.log(prob)

    return float(total_ll / n)


def calculate_expected_calibration_error(
    predicted_probs: List[float],  # Probability assigned to the winning/focal class
    actual_binary: List[int],       # 1 if focal outcome occurred, 0 otherwise
    num_bins: int = 10,
) -> float:
    """
    Expected Calibration Error (ECE) across probability bins:
    ECE = sum_m (|B_m| / N) * |acc(B_m) - conf(B_m)|
    """
    if not predicted_probs or len(predicted_probs) != len(actual_binary):
        raise ValueError("Probabilities and outcomes must have identical non-empty length")
    if num_bins <= 0:
        raise ValueError(f"num_bins must be positive, got {num_bins}")

    n = len(predicted_probs)
    for p in predicted_probs:
        if not (0.0 <= p <= 1.0):
            raise ValueError(f"Predicted probability must be between 0 and 1, got {p}")
    for y in actual_binary:
        if y not in (0, 1):
            raise ValueError(f"Actual binary outcome must be 0 or 1, got {y}")

    bins = np.linspace(0.0, 1.0, num_bins + 1)
    ece = 0.0

    for i in range(num_bins):
        bin_lower = bins[i]
        bin_upper = bins[i + 1]

        # Select items in bin
        in_bin = [
            j for j in range(n)
            if (predicted_probs[j] >= bin_lower and (predicted_probs[j] < bin_upper or (i == num_bins - 1 and predicted_probs[j] <= bin_upper)))
        ]

        bin_size = len(in_bin)
        if bin_size > 0:
            avg_confidence = float(np.mean([predicted_probs[j] for j in in_bin]))
            avg_accuracy = float(np.mean([actual_binary[j] for j in in_bin]))
            ece += (bin_size / n) * abs(avg_accuracy - avg_confidence)

    return float(ece)
