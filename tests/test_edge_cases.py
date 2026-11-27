"""Edge cases and boundary tests for quantitative engine and API."""

from datetime import datetime, timedelta, timezone
import math
import numpy as np
import pytest
from starlette.testclient import TestClient
from apps.api.main import app
from football_engine.contracts.models import (
    Fixture,
    FixtureStatus,
    League,
    LineupStatus,
    OddsFormat,
    Team,
)
from football_engine.features.form import (
    MatchHistoryEntry,
    calculate_opponent_adjusted_form,
    calculate_time_weight,
)
from football_engine.models.dixon_coles import DixonColesModel
from football_engine.models.elo import DynamicEloEngine
from football_engine.normalization.odds import (
    convert_to_decimal_odds,
    devig_proportional,
    devig_shin,
)
from football_engine.prediction.engine import FootballPredictionEngine

client = TestClient(app)


def test_dixon_coles_extreme_intensities():
    dc = DixonColesModel(max_goals=8)

    # Very low goal intensity (e.g., 0.35 goals)
    low_m = dc.generate_score_matrix(lambda_home=0.35, lambda_away=0.30, rho=-0.05)
    assert np.all(low_m >= 0.0)
    assert np.isclose(np.sum(low_m), 1.0, atol=1e-5)
    # 0-0 should be highest probability
    assert low_m[0, 0] > low_m[1, 1]

    # High goal intensity (e.g., 4.2 goals)
    high_m = dc.generate_score_matrix(lambda_home=3.8, lambda_away=2.5, rho=-0.02)
    assert np.all(high_m >= 0.0)
    assert np.isclose(np.sum(high_m), 1.0, atol=1e-5)


def test_elo_extreme_rating_differences():
    engine = DynamicEloEngine()

    # Heavy favorite vs severe underdog (2100 vs 1300)
    e_h, e_a = engine.calculate_expected_score(2100.0, 1300.0)
    assert e_h > 0.95
    assert e_a < 0.05
    assert math.isclose(e_h + e_a, 1.0)

    # Blowout scoreline update (8-0)
    r_h, r_a = engine.update_ratings(2100.0, 1300.0, home_goals=8, away_goals=0)
    # Expected outcome was win, so rating gain is small even with high margin
    assert r_h > 2100.0
    assert (r_h - 2100.0) < 15.0


def test_form_decay_empty_and_future_records():
    now = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)

    # Empty history
    assert calculate_opponent_adjusted_form([], as_of_date=now) == 0.0

    # Negative elapsed days (future match record)
    assert calculate_time_weight(-5.0) == 1.0

    future_history = [
        MatchHistoryEntry(
            match_date=now + timedelta(days=2),
            actual_score_points=1.0,
            expected_score_points=0.5,
            goals_for=2,
            goals_against=0,
            is_home=True,
        )
    ]
    # Future match should be ignored
    assert calculate_opponent_adjusted_form(future_history, as_of_date=now) == 0.0


def test_two_way_market_devig_shin():
    # 2-way market (e.g. Over/Under odds or Tennis match)
    two_way_odds = {"over": 1.91, "under": 1.91}
    result = devig_shin(two_way_odds)

    assert result.overround > 1.0
    assert math.isclose(result.devigged_probabilities["over"], 0.50, abs_tol=1e-2)
    assert math.isclose(result.devigged_probabilities["under"], 0.50, abs_tol=1e-2)


def test_prediction_abstention_on_low_coverage():
    engine = FootballPredictionEngine()
    fixture = Fixture(
        id="test-fix",
        league=League(id="L1", name="Test League", country="Test", season=2026),
        home_team=Team(id="T1", name="Team 1", short_name="T1", country="Test"),
        away_team=Team(id="T2", name="Team 2", short_name="T2", country="Test"),
        kickoff_time=datetime.now(timezone.utc),
    )

    # Data coverage score 0.35 is below threshold 0.50 -> MUST ABSTAIN
    pred = engine.predict_fixture(fixture, data_coverage_score=0.35)
    assert pred.is_abstain is True
    assert pred.abstain_reason is not None
    assert "Data coverage score below" in pred.abstain_reason


def test_api_404_and_400_error_handling():
    # Nonexistent fixture returns 404
    resp_404 = client.get("/api/v1/fixtures/non-existent-id")
    assert resp_404.status_code == 404

    # Nonexistent team returns 404
    resp_team_404 = client.get("/api/v1/teams/non-existent-team")
    assert resp_team_404.status_code == 404

    # Invalid target_date returns 400
    resp_400 = client.get("/api/v1/fixtures?target_date=invalid-date")
    assert resp_400.status_code == 400

    # Invalid negative odds returns 422 or 400
    resp_neg_odds = client.post("/api/v1/market/devig", json={
        "odds_format": "decimal",
        "home_odds": -1.5,
        "draw_odds": 3.0,
        "away_odds": 4.0,
    })
    assert resp_neg_odds.status_code in (400, 422)
