"""Out-of-fold chronological probability calibration (1X2 Temperature Scaling & Binary Platt)."""

from __future__ import annotations

import hashlib
import json
import math
from datetime import datetime
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from pydantic import BaseModel, Field
from scipy.optimize import minimize, minimize_scalar

from football_engine.evaluation.metrics import calculate_expected_calibration_error


class CalibrationArtifact(BaseModel):
    artifact_hash: str
    trained_through_utc: datetime
    n_samples: int
    temperature_1x2: float = 1.0
    ece_before: float = 0.0
    ece_after: float = 0.0
    binary_params: Dict[str, Tuple[float, float]] = Field(default_factory=dict)
    outcome_bias_1x2: Tuple[float, float, float] = (0.0, 0.0, 0.0)

    def apply_1x2(self, probs: Tuple[float, float, float]) -> Tuple[float, float, float]:
        scaled = apply_temperature_1x2(probs, self.temperature_1x2)
        logits = [math.log(max(1e-12, p)) + bias for p, bias in zip(scaled, self.outcome_bias_1x2)]
        offset = max(logits)
        home, draw, away = (math.exp(logit - offset) for logit in logits)
        total = home + draw + away
        return home / total, draw / total, away / total


def apply_temperature_1x2(
    probs: Tuple[float, float, float],
    temperature: float,
    eps: float = 1e-12,
) -> Tuple[float, float, float]:
    """Apply temperature scaling to a 1X2 probability simplex while preserving sum = 1.0."""
    t = max(0.25, min(5.0, float(temperature)))
    if abs(t - 1.0) < 1e-6:
        s = sum(probs)
        return (probs[0] / s, probs[1] / s, probs[2] / s) if s > 0 else (1 / 3, 1 / 3, 1 / 3)
    logits = [math.log(max(eps, p)) / t for p in probs]
    m = max(logits)
    exps = [math.exp(l - m) for l in logits]
    s = sum(exps)
    return (exps[0] / s, exps[1] / s, exps[2] / s)


def apply_binary_platt(p: float, a: float, b: float, eps: float = 1e-12) -> float:
    """Apply Platt logistic calibration on logit(p)."""
    pc = min(1.0 - eps, max(eps, float(p)))
    logit = math.log(pc / (1.0 - pc))
    z = max(-30.0, min(30.0, a * logit + b))
    return 1.0 / (1.0 + math.exp(-z))


def fit_temperature_1x2(
    probs_1x2: Sequence[Tuple[float, float, float]],
    actuals_1x2: Sequence[int],
    eps: float = 1e-12,
) -> Tuple[float, float, float]:
    """Fit scalar temperature T > 0 minimizing multiclass log loss. Returns (T, ece_before, ece_after)."""
    if len(probs_1x2) < 20:
        return 1.0, 0.0, 0.0

    y_arr = np.asarray(actuals_1x2, dtype=np.int64)
    p_arr = np.clip(np.asarray(probs_1x2, dtype=np.float64), eps, 1.0)
    log_p = np.log(p_arr)

    top_p_before = [float(max(p)) for p in probs_1x2]
    top_hit_before = [1 if int(np.argmax(p)) == y else 0 for p, y in zip(probs_1x2, actuals_1x2)]
    ece_before = calculate_expected_calibration_error(top_p_before, top_hit_before, num_bins=10)

    def _nll(t: float) -> float:
        scaled = log_p / t
        scaled -= np.max(scaled, axis=1, keepdims=True)
        exps = np.exp(scaled)
        sm = exps / np.sum(exps, axis=1, keepdims=True)
        chosen = sm[np.arange(len(y_arr)), y_arr]
        return float(-np.mean(np.log(np.clip(chosen, eps, 1.0))))

    res = minimize_scalar(_nll, bounds=(0.5, 3.0), method="bounded")
    best_t = float(res.x) if res.success else 1.0

    cal_probs = [apply_temperature_1x2(p, best_t) for p in probs_1x2]
    top_p_after = [float(max(p)) for p in cal_probs]
    top_hit_after = [1 if int(np.argmax(p)) == y else 0 for p, y in zip(cal_probs, actuals_1x2)]
    ece_after = calculate_expected_calibration_error(top_p_after, top_hit_after, num_bins=10)

    # Guard: only accept temperature if it does not materially worsen ECE
    if ece_after > ece_before + 0.015:
        return 1.0, round(ece_before, 5), round(ece_before, 5)
    return round(best_t, 5), round(ece_before, 5), round(ece_after, 5)


def fit_binary_platt(
    probs: Sequence[float],
    actuals: Sequence[int],
    eps: float = 1e-12,
) -> Tuple[float, float]:
    """Fit regularized Platt scaling (a, b) on logit(p)."""
    if len(probs) < 30:
        return (1.0, 0.0)
    p_arr = np.clip(np.asarray(probs, dtype=np.float64), eps, 1.0 - eps)
    logits = np.log(p_arr / (1.0 - p_arr))
    y = np.asarray(actuals, dtype=np.float64)

    def _loss(params: np.ndarray) -> float:
        a, b = float(params[0]), float(params[1])
        z = np.clip(a * logits + b, -30.0, 30.0)
        q = 1.0 / (1.0 + np.exp(-z))
        q = np.clip(q, eps, 1.0 - eps)
        nll = -np.mean(y * np.log(q) + (1.0 - y) * np.log(1.0 - q))
        reg = 1e-3 * ((a - 1.0) ** 2 + b**2)
        return float(nll + reg)

    res = minimize(_loss, x0=np.array([1.0, 0.0]), bounds=[(0.3, 2.5), (-1.5, 1.5)])
    if not res.success:
        return (1.0, 0.0)
    return (round(float(res.x[0]), 5), round(float(res.x[1]), 5))


def build_calibration_artifact(
    trained_through_utc: datetime,
    probs_1x2: Sequence[Tuple[float, float, float]],
    actuals_1x2: Sequence[int],
    binary_datasets: Optional[Dict[str, Tuple[Sequence[float], Sequence[int]]]] = None,
    *,
    fit_outcome_bias: bool = False,
) -> CalibrationArtifact:
    t_1x2, ece_b, ece_a = fit_temperature_1x2(probs_1x2, actuals_1x2)
    b_params: Dict[str, Tuple[float, float]] = {}
    if binary_datasets:
        for name, (ps, ys) in binary_datasets.items():
            b_params[name] = fit_binary_platt(ps, ys)

    bias = (0.0, 0.0, 0.0)
    if fit_outcome_bias and len(actuals_1x2) >= 100 and len(set(actuals_1x2)) == 3:
        scaled = np.array([apply_temperature_1x2(p, t_1x2) for p in probs_1x2])
        logp = np.log(np.clip(scaled, 1e-12, 1))
        targets = np.asarray(actuals_1x2)

        def loss(params: np.ndarray) -> float:
            logits = logp + np.array([params[0], params[1], 0.0])
            nll = np.logaddexp.reduce(logits, axis=1) - logits[np.arange(len(targets)), targets]
            return float(nll.mean() + 0.02 * np.dot(params, params))

        fit = minimize(loss, np.zeros(2), bounds=[(-0.5, 0.5), (-0.5, 0.5)])
        if fit.success and loss(fit.x) < loss(np.zeros(2)):
            candidate = scaled * np.exp([*fit.x, 0.0])
            candidate /= candidate.sum(axis=1, keepdims=True)
            hits = (candidate.argmax(axis=1) == targets).astype(int)
            candidate_ece = calculate_expected_calibration_error(candidate.max(axis=1).tolist(), hits.tolist(), num_bins=10)
            if candidate_ece <= ece_a + 0.015:
                bias = (float(fit.x[0]), float(fit.x[1]), 0.0)
                ece_a = round(candidate_ece, 5)

    payload = {
        "trained_through_utc": trained_through_utc.isoformat(),
        "n_samples": len(probs_1x2),
        "temperature_1x2": t_1x2,
        "binary_params": b_params,
        "outcome_bias_1x2": bias,
    }
    h = hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()[:16]
    return CalibrationArtifact(
        artifact_hash=h,
        trained_through_utc=trained_through_utc,
        n_samples=len(probs_1x2),
        temperature_1x2=t_1x2,
        ece_before=ece_b,
        ece_after=ece_a,
        binary_params=b_params,
        outcome_bias_1x2=bias,
    )
