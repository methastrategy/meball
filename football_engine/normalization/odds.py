"""Odds normalization, format conversion, and de-vigging algorithms (Proportional & Shin)."""

from __future__ import annotations
import math
from typing import Dict, List, Tuple
from football_engine.contracts.models import MarketDeVigResult, OddsFormat


def convert_to_decimal_odds(odds_value: float, odds_format: OddsFormat) -> float:
    """
    Converts various international bookmaker odds formats to decimal odds (European).
    Formats:
    - Decimal: O (O > 1.0)
    - Hong Kong: O = 1 + o (o > 0)
    - Malay:
        if o > 0: O = 1 + o
        if o < 0: O = 1 + (1 / abs(o))
    - Indonesian:
        if o > 0: O = 1 + o
        if o < 0: O = 1 + (1 / abs(o))
    """
    if math.isnan(odds_value) or math.isinf(odds_value):
        raise ValueError(f"Odds value must be a finite number, got {odds_value}")

    if odds_format == OddsFormat.DECIMAL:
        if odds_value <= 1.0:
            raise ValueError(f"Decimal odds must be strictly greater than 1.0, got {odds_value}")
        return float(odds_value)

    elif odds_format == OddsFormat.HONG_KONG:
        if odds_value <= 0.0:
            raise ValueError(f"Hong Kong odds must be positive, got {odds_value}")
        return float(1.0 + odds_value)

    elif odds_format in (OddsFormat.MALAY, OddsFormat.INDONESIAN):
        if math.isclose(odds_value, 0.0):
            raise ValueError(f"{odds_format.value} odds cannot be 0.0")
        if odds_value > 0.0:
            return float(1.0 + odds_value)
        else:
            return float(1.0 + (1.0 / abs(odds_value)))

    raise ValueError(f"Unsupported odds format: {odds_format}")


def devig_proportional(decimal_odds: Dict[str, float]) -> MarketDeVigResult:
    """
    Performs proportional (multiplicative) de-vigging.
    q_i = 1 / O_i
    Overround = sum(q_i)
    p_i = q_i / Overround
    """
    implied_raw = {}
    for key, odds in decimal_odds.items():
        if odds <= 1.0:
            raise ValueError(f"Decimal odds for {key} must be > 1.0, got {odds}")
        implied_raw[key] = 1.0 / odds

    overround = sum(implied_raw.values())
    margin_pct = (overround - 1.0) * 100.0

    devigged = {k: v / overround for k, v in implied_raw.items()}

    return MarketDeVigResult(
        overround=round(overround, 4),
        margin_percent=round(margin_pct, 2),
        implied_raw={k: round(v, 4) for k, v in implied_raw.items()},
        devigged_probabilities={k: round(v, 4) for k, v in devigged.items()},
        shin_z_factor=None,
    )


def devig_shin(
    decimal_odds: Dict[str, float],
    max_iterations: int = 1000,
    convergence_threshold: float = 1e-10,
) -> MarketDeVigResult:
    """
    Shin's method for calculating true probabilities from bookmaker odds by modeling
    an informed trader proportion 'z' (Shin 1991, 1993; Jullien & Salanié 1994).
    """
    keys = list(decimal_odds.keys())
    odds_vals = [decimal_odds[k] for k in keys]
    n = len(odds_vals)

    if n < 2:
        raise ValueError("Must have at least 2 outcomes for Shin de-vigging")

    for o in odds_vals:
        if o <= 1.0:
            raise ValueError(f"Decimal odds must be > 1.0, got {o}")

    inverse_odds = [1.0 / o for o in odds_vals]
    sum_inverse_odds = sum(inverse_odds)
    margin_pct = (sum_inverse_odds - 1.0) * 100.0

    if sum_inverse_odds <= 1.0001:
        return devig_proportional(decimal_odds)

    if n == 2:
        diff_inverse_odds = inverse_odds[0] - inverse_odds[1]
        denom = sum_inverse_odds * (diff_inverse_odds**2 - 1.0)
        if abs(denom) > 1e-12:
            z = ((sum_inverse_odds - 1.0) * (diff_inverse_odds**2 - sum_inverse_odds)) / denom
        else:
            z = 0.0
    else:
        # Fixed point iteration for z
        delta = float("inf")
        z = 0.0
        iterations = 0
        denominator = float(n - 2)

        while delta > convergence_threshold and iterations < max_iterations:
            z0 = z
            accum = sum(
                math.sqrt(max(0.0, z**2 + 4.0 * (1.0 - z) * (io**2) / sum_inverse_odds))
                for io in inverse_odds
            )
            z = (accum - 2.0) / denominator
            delta = abs(z - z0)
            iterations += 1

    # Clamp z to valid interval [0, 1)
    z = max(0.0, min(0.999, z))

    # Calculate probabilities
    if math.isclose(z, 1.0):
        devigged_list = [io / sum_inverse_odds for io in inverse_odds]
    else:
        devigged_list = [
            (math.sqrt(max(0.0, z**2 + 4.0 * (1.0 - z) * (io**2) / sum_inverse_odds)) - z)
            / (2.0 * (1.0 - z))
            for io in inverse_odds
        ]

    # Normalize to strictly ensure sum = 1.0
    prob_sum = sum(devigged_list)
    if prob_sum > 0:
        devigged_list = [p / prob_sum for p in devigged_list]

    devigged_dict = {keys[i]: round(devigged_list[i], 4) for i in range(n)}
    implied_raw_dict = {keys[i]: round(inverse_odds[i], 4) for i in range(n)}

    return MarketDeVigResult(
        overround=round(sum_inverse_odds, 4),
        margin_percent=round(margin_pct, 2),
        implied_raw=implied_raw_dict,
        devigged_probabilities=devigged_dict,
        shin_z_factor=round(z, 4),
    )
