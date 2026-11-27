"""Tests for odds normalization, format conversion, and de-vigging algorithms."""

import pytest
import math
from football_engine.contracts.models import OddsFormat
from football_engine.normalization.odds import (
    convert_to_decimal_odds,
    devig_proportional,
    devig_shin,
)


def test_convert_decimal_odds():
    assert convert_to_decimal_odds(2.50, OddsFormat.DECIMAL) == 2.50
    with pytest.raises(ValueError):
        convert_to_decimal_odds(0.95, OddsFormat.DECIMAL)


def test_convert_hong_kong_odds():
    assert convert_to_decimal_odds(0.85, OddsFormat.HONG_KONG) == 1.85
    with pytest.raises(ValueError):
        convert_to_decimal_odds(-0.5, OddsFormat.HONG_KONG)


def test_convert_malay_odds():
    # Positive Malay odds
    assert convert_to_decimal_odds(0.90, OddsFormat.MALAY) == 1.90
    # Negative Malay odds: 1 + 1 / abs(-0.80) = 1 + 1.25 = 2.25
    assert math.isclose(convert_to_decimal_odds(-0.80, OddsFormat.MALAY), 2.25)


def test_convert_indonesian_odds():
    # Positive Indonesian
    assert convert_to_decimal_odds(1.20, OddsFormat.INDONESIAN) == 2.20
    # Negative Indonesian: 1 + 1 / abs(-1.25) = 1 + 0.8 = 1.80
    assert math.isclose(convert_to_decimal_odds(-1.25, OddsFormat.INDONESIAN), 1.80)


def test_devig_proportional():
    odds = {"home": 2.0, "draw": 3.4, "away": 4.0}
    result = devig_proportional(odds)
    
    assert result.overround > 1.0
    assert result.margin_percent > 0.0
    probs = result.devigged_probabilities
    total_prob = sum(probs.values())
    assert math.isclose(total_prob, 1.0, abs_tol=1e-3)


def test_devig_shin():
    odds = {"home": 1.85, "draw": 3.75, "away": 4.50}
    result = devig_shin(odds)

    assert result.overround > 1.0
    assert result.shin_z_factor is not None
    assert result.shin_z_factor >= 0.0
    probs = result.devigged_probabilities
    total_prob = sum(probs.values())
    assert math.isclose(total_prob, 1.0, abs_tol=1e-3)
