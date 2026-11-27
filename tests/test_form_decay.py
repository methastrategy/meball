"""Tests for time-decay weighting and opponent-adjusted form residuals."""

from datetime import datetime, timedelta, timezone
import math
import pytest
from football_engine.features.form import (
    MatchHistoryEntry,
    calculate_time_weight,
    calculate_opponent_adjusted_form,
)


def test_time_weight_exponential_decay():
    # At t=0, weight is 1.0
    assert math.isclose(calculate_time_weight(0.0, half_life_days=45.0), 1.0)
    # At t=45, weight is 0.5
    assert math.isclose(calculate_time_weight(45.0, half_life_days=45.0), 0.5)
    # At t=90, weight is 0.25
    assert math.isclose(calculate_time_weight(90.0, half_life_days=45.0), 0.25)


def test_opponent_adjusted_form():
    now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
    
    # Match 1: 5 days ago, team was underdog (expected E=0.25) but won (S=1.0) -> residual = +0.75
    # Match 2: 15 days ago, team was heavy favorite (expected E=0.85) and drew (S=0.5) -> residual = -0.35
    history = [
        MatchHistoryEntry(
            match_date=now - timedelta(days=5),
            actual_score_points=1.0,
            expected_score_points=0.25,
            goals_for=2,
            goals_against=1,
            is_home=False,
            coach_id="coach_A",
        ),
        MatchHistoryEntry(
            match_date=now - timedelta(days=15),
            actual_score_points=0.5,
            expected_score_points=0.85,
            goals_for=1,
            goals_against=1,
            is_home=True,
            coach_id="coach_A",
        ),
    ]

    form_score = calculate_opponent_adjusted_form(history, as_of_date=now, half_life_days=45.0)
    # Form should be positive overall because the huge underdog win carries high recency weight
    assert form_score > 0.0


def test_coach_change_discount():
    now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)
    
    # Match 1: 10 days ago under old coach (lost badly, residual = -0.50)
    # Match 2: 10 days ago under new coach (won well, residual = +0.50)
    history = [
        MatchHistoryEntry(
            match_date=now - timedelta(days=10),
            actual_score_points=0.0,
            expected_score_points=0.50,
            goals_for=0,
            goals_against=2,
            is_home=False,
            coach_id="old_coach",
        ),
        MatchHistoryEntry(
            match_date=now - timedelta(days=10),
            actual_score_points=1.0,
            expected_score_points=0.50,
            goals_for=2,
            goals_against=0,
            is_home=True,
            coach_id="new_coach",
        ),
    ]

    # When current_coach_id is new_coach, old_coach's negative residual is discounted by 50%
    # weight_new = w, weight_old = 0.5 * w
    # Form = (w * 0.5 + 0.5*w * -0.5) / (w + 0.5*w) = (0.5 - 0.25) / 1.5 = 0.25 / 1.5 = +0.1667
    form_new_coach = calculate_opponent_adjusted_form(
        history, as_of_date=now, current_coach_id="new_coach"
    )
    assert math.isclose(form_new_coach, 0.25 / 1.5, abs_tol=1e-3)
    assert form_new_coach > 0.0

    # When undiscounted (no coach specified), weights are equal so residual is 0.0
    form_undiscounted = calculate_opponent_adjusted_form(
        history, as_of_date=now, current_coach_id=None
    )
    assert math.isclose(form_undiscounted, 0.0, abs_tol=1e-3)
