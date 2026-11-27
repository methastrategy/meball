"""Tests for M1 Dynamic Elo rating system."""

import pytest
import math
from football_engine.models.elo import DynamicEloEngine


def test_elo_expected_score_symmetry_and_home_adv():
    engine = DynamicEloEngine(home_advantage=65.0)

    # With home advantage, equal ratings should yield e_home > e_away
    e_h, e_a = engine.calculate_expected_score(1500.0, 1500.0, is_neutral_venue=False)
    assert e_h > e_a
    assert math.isclose(e_h + e_a, 1.0)

    # Neutral venue with equal ratings should be exactly 0.5 each
    e_h_neut, e_a_neut = engine.calculate_expected_score(1500.0, 1500.0, is_neutral_venue=True)
    assert math.isclose(e_h_neut, 0.5)
    assert math.isclose(e_a_neut, 0.5)


def test_goal_difference_multiplier():
    # Diff <= 1: G = 1.0
    assert DynamicEloEngine.calculate_goal_difference_multiplier(1, 0) == 1.0
    assert DynamicEloEngine.calculate_goal_difference_multiplier(2, 2) == 1.0

    # Diff == 2: G = 1.5
    assert DynamicEloEngine.calculate_goal_difference_multiplier(3, 1) == 1.5

    # Diff >= 3: G = (11 + diff) / 8
    assert DynamicEloEngine.calculate_goal_difference_multiplier(4, 1) == (11 + 3) / 8.0
    assert DynamicEloEngine.calculate_goal_difference_multiplier(5, 0) == (11 + 5) / 8.0


def test_elo_rating_updates():
    engine = DynamicEloEngine(k_factor=24.0)

    # Home win
    r_h, r_a = engine.update_ratings(1600.0, 1500.0, home_goals=2, away_goals=0)
    assert r_h > 1600.0
    assert r_a < 1500.0

    # Upsets yield larger updates than expected wins
    # Away team with lower rating wins at home team's ground
    r_h_upset, r_a_upset = engine.update_ratings(1700.0, 1400.0, home_goals=0, away_goals=1)
    delta_upset = r_a_upset - 1400.0

    r_h_expected, r_a_expected = engine.update_ratings(1700.0, 1400.0, home_goals=1, away_goals=0)
    delta_expected = r_h_expected - 1700.0

    assert delta_upset > delta_expected


def test_season_mean_regression():
    engine = DynamicEloEngine(default_rating=1500.0, mean_reversion_rate=0.20)
    # High rating regresses down toward 1500
    regressed = engine.season_mean_regression(1800.0)
    assert 1500.0 < regressed < 1800.0
    assert regressed == round(0.8 * 1800.0 + 0.2 * 1500.0, 2)
