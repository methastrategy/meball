"""Tests for M10 Live Conditional Goal Intensity and Game-State Progression."""

import pytest
import math
from football_engine.models.live_intensity import calculate_live_conditional_intensity


def test_live_intensity_minute_zero_baseline():
    # At minute 0, intensities match pre-match lambdas
    rem_h, rem_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=1.80,
        pre_match_lambda_away=1.20,
        current_minute=0,
        current_home_goals=0,
        current_away_goals=0,
    )
    assert math.isclose(rem_h, 1.80, abs_tol=1e-2)
    assert math.isclose(rem_a, 1.20, abs_tol=1e-2)


def test_live_intensity_time_decay():
    # At minute 45 (half time, 0-0), remaining time is 50%, so intensities should be ~half
    rem_h, rem_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=2.00,
        pre_match_lambda_away=1.00,
        current_minute=45,
        current_home_goals=0,
        current_away_goals=0,
    )
    assert math.isclose(rem_h, 1.00, abs_tol=1e-2)
    assert math.isclose(rem_a, 0.50, abs_tol=1e-2)

    # At minute 90, match is over -> 0.0 remaining
    end_h, end_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=2.00,
        pre_match_lambda_away=1.00,
        current_minute=90,
        current_home_goals=0,
        current_away_goals=0,
    )
    assert end_h == 0.0
    assert end_a == 0.0


def test_live_intensity_game_state_urgency():
    # Minute 60: Home is leading 2-0 (Home diff = +2)
    # Trailing team (Away) attacks aggressively (+15%), Leading team (Home) protects lead (-10%)
    rem_h, rem_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=1.50,
        pre_match_lambda_away=1.50,
        current_minute=60,
        current_home_goals=2,
        current_away_goals=0,
    )
    # Remaining time ratio: 30 / 90 = 1/3
    # Baseline for each: 1.50 * (1/3) = 0.50
    # Home: 0.50 * 0.90 = 0.45
    # Away: 0.50 * 1.15 = 0.575
    assert math.isclose(rem_h, 0.45, abs_tol=1e-2)
    assert math.isclose(rem_a, 0.575, abs_tol=1e-2)
    assert rem_a > rem_h


def test_live_intensity_red_card_manpower():
    # Minute 30: Home has 1 red card
    # Home attack drops by 25% (x0.75), Away attack boosts by 20% (x1.20)
    rem_h, rem_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=1.50,
        pre_match_lambda_away=1.50,
        current_minute=30,
        current_home_goals=0,
        current_away_goals=0,
        home_red_cards=1,
        away_red_cards=0,
    )
    # Base: 1.50 * (60/90) = 1.00
    # Home: 1.00 * 0.75 = 0.75
    # Away: 1.00 * 1.20 = 1.20
    assert math.isclose(rem_h, 0.75, abs_tol=1e-2)
    assert math.isclose(rem_a, 1.20, abs_tol=1e-2)


def test_live_intensity_boundary_and_guards():
    # Negative minute clamped to 0
    rem_h, rem_a = calculate_live_conditional_intensity(
        pre_match_lambda_home=1.0,
        pre_match_lambda_away=1.0,
        current_minute=-10,
        current_home_goals=0,
        current_away_goals=0,
    )
    assert rem_h == 1.0
    assert rem_a == 1.0

    # Negative red cards clamped to 0
    rem_h_neg, _ = calculate_live_conditional_intensity(
        pre_match_lambda_home=1.0,
        pre_match_lambda_away=1.0,
        current_minute=0,
        current_home_goals=0,
        current_away_goals=0,
        home_red_cards=-2,
    )
    assert rem_h_neg == 1.0

    # Invalid match duration raises ValueError
    with pytest.raises(ValueError):
        calculate_live_conditional_intensity(
            pre_match_lambda_home=1.0,
            pre_match_lambda_away=1.0,
            current_minute=0,
            current_home_goals=0,
            current_away_goals=0,
            match_duration_minutes=0,
        )
