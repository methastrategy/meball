"""Unit and integration tests for SofaScore-grade Live Match Centre endpoints and models."""

import pytest
import httpx
from apps.api.main import app
from football_engine.contracts.models import (
    InPlayMatchStatistics,
    MatchEventType,
    PlayerPitchPosition,
)


@pytest.mark.asyncio
async def test_get_match_center_success():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/fix-ucl-001/match-center")
        assert res.status_code == 200
        data = res.json()

        assert data["fixture_id"] == "fix-ucl-001"
        assert data["status"] == "LIVE"
        assert data["minute"] == 62
        assert data["period"] == "2H"
        assert data["score"]["home"] == 1
        assert data["score"]["away"] == 1
        assert data["aggregate_score"] == {"home": 3, "away": 2}

        # Check events
        assert len(data["events"]) >= 3
        first_goal = [e for e in data["events"] if e["event_type"] == "GOAL"][0]
        assert first_goal["player_name"] == "Vinicius Junior"
        assert first_goal["minute"] == 23

        # Check statistics
        stats = data["statistics"]
        assert stats["possession_home"] + stats["possession_away"] == 100
        assert stats["shots_home"] > 0
        assert stats["shots_on_target_home"] > 0

        # Check lineups
        lineups = data["lineups"]
        assert lineups["home"]["formation"] == "4-3-3"
        assert lineups["away"]["formation"] == "4-2-3-1"
        assert len(lineups["home"]["starters"]) == 11
        assert len(lineups["away"]["starters"]) == 11

        # Check momentum
        assert len(data["momentum"]) >= 5

        # Check live standings
        assert len(data["live_standings"]) >= 4
        assert data["live_standings"][0]["rank"] == 1


@pytest.mark.asyncio
async def test_get_match_center_404():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/non-existent-fixture/match-center")
        assert res.status_code == 404
        assert "not found" in res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_get_match_events_endpoint():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/fix-ucl-001/events")
        assert res.status_code == 200
        events = res.json()
        assert isinstance(events, list)
        assert len(events) >= 3
        event_types = {e["event_type"] for e in events}
        assert "GOAL" in event_types
        assert "YELLOW_CARD" in event_types


@pytest.mark.asyncio
async def test_get_match_statistics_endpoint():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/fix-ucl-001/statistics")
        assert res.status_code == 200
        stats = res.json()
        assert stats["possession_home"] == 54
        assert stats["possession_away"] == 46
        assert stats["expected_goals_home"] == 1.65
        assert stats["expected_goals_away"] == 1.12


@pytest.mark.asyncio
async def test_get_match_lineups_endpoint():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/fix-ucl-001/lineups")
        assert res.status_code == 200
        lineups = res.json()
        assert lineups["home"]["coach"] == "Carlo Ancelotti"
        assert lineups["away"]["coach"] == "Vincent Kompany"

        # Verify pitch coordinates are valid percentages
        for player in lineups["home"]["starters"]:
            assert 0.0 <= player["grid_x"] <= 100.0
            assert 0.0 <= player["grid_y"] <= 100.0
            if player["rating"] is not None:
                assert 1.0 <= player["rating"] <= 10.0


@pytest.mark.asyncio
async def test_get_match_momentum_endpoint():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/fixtures/fix-ucl-001/momentum")
        assert res.status_code == 200
        pts = res.json()
        assert len(pts) >= 5
        for p in pts:
            assert 0 <= p["minute"] <= 130
            assert -100.0 <= p["value"] <= 100.0


def test_possession_sum_invariant():
    # Invariant: possession must sum to 100
    with pytest.raises(ValueError, match="Possession must sum to 100%"):
        InPlayMatchStatistics(
            possession_home=55,
            possession_away=55,  # 110 != 100
        )
