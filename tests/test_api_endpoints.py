"""Integration tests for FastAPI endpoints."""

import pytest
from starlette.testclient import TestClient
from apps.api.main import app

client = TestClient(app)


def test_health_check_endpoint():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["version"] == "1.0.0"
    assert "services" in data
    assert data["services"]["prediction_engine"] == "ready"


def test_list_fixtures_endpoint():
    response = client.get("/api/v1/fixtures?target_date=2026-11-28")
    assert response.status_code == 200
    data = response.json()
    assert data["query_date"] == "2026-11-28"
    assert data["total"] >= 2
    assert len(data["fixtures"]) >= 2


def test_list_live_fixtures():
    response = client.get("/api/v1/fixtures/live")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) >= 1
    assert data[0]["status"] == "LIVE"


def test_get_single_fixture():
    response = client.get("/api/v1/fixtures/fix-pl-001")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "fix-pl-001"
    assert data["home_team"]["name"] == "Arsenal FC"


def test_get_prediction_endpoint():
    response = client.get("/api/v1/predictions/fix-pl-001")
    assert response.status_code == 200
    data = response.json()
    assert data["fixture_id"] == "fix-pl-001"
    assert data["model_version"] == "v1.1-dc-poisson"

    # Probability sum invariant verification
    p = data["probabilities"]
    assert round(p["home_win"] + p["draw"] + p["away_win"], 3) == 1.0
    assert len(data["top_scores"]) == 5
    assert "derivative_markets" in data


def test_get_team_ratings():
    response = client.get("/api/v1/teams/ARS/ratings")
    assert response.status_code == 200
    data = response.json()
    assert data["team"]["id"] == "ARS"
    assert data["elo_rating"] > 1600.0


def test_devig_endpoint_proportional():
    payload = {
        "odds_format": "decimal",
        "home_odds": 1.95,
        "draw_odds": 3.60,
        "away_odds": 4.20,
        "method": "proportional",
    }
    response = client.post("/api/v1/market/devig", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["overround"] > 1.0
    probs = data["devigged_probabilities"]
    assert round(probs["home"] + probs["draw"] + probs["away"], 3) == 1.0


def test_devig_endpoint_shin():
    payload = {
        "odds_format": "decimal",
        "home_odds": 1.85,
        "draw_odds": 3.75,
        "away_odds": 4.50,
        "method": "shin",
    }
    response = client.post("/api/v1/market/devig", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["overround"] > 1.0
    assert data["shin_z_factor"] is not None
    probs = data["devigged_probabilities"]
    assert round(probs["home"] + probs["draw"] + probs["away"], 3) == 1.0
