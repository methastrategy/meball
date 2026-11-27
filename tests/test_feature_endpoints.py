"""Tests for FastAPI features analysis and snapshot endpoints."""

from datetime import datetime, timedelta, timezone
import pytest
from starlette.testclient import TestClient

from apps.api.main import app

client = TestClient(app)


def test_get_feature_analysis_success():
    # Use sandbox fixture_id "fix-pl-001"
    response = client.get("/api/v1/features/analysis/fix-pl-001")
    assert response.status_code == 200

    data = response.json()
    assert data["fixture_id"] == "fix-pl-001"
    assert data["league_id"] == "PL"
    assert data["league_tier"] == 1
    assert data["league_elo_offset"] == 140.0
    assert data["data_coverage_score"] > 0.50

    # Multi-window form present
    assert "form_15d" in data["home_form"]
    assert "form_90d" in data["home_form"]
    assert "residual_variance" in data["home_form"]

    # Tactical matchup interactions present
    assert "net_home_intensity_delta" in data["tactical_matchup"]
    assert "qualitative_narratives" in data["tactical_matchup"]
    assert len(data["tactical_matchup"]["qualitative_narratives"]) > 0


def test_get_feature_analysis_404():
    response = client.get("/api/v1/features/analysis/non_existent_fixture")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_generate_snapshot_endpoint_success():
    now_utc = datetime.now(timezone.utc)
    cutoff = now_utc - timedelta(hours=2)

    payload = {
        "fixture_id": "fix-pl-001",
        "data_cutoff_at": cutoff.isoformat(),
        "horizon": "T-2h",
        "lineup_status": "PROBABLE",
    }

    response = client.post("/api/v1/features/snapshots/generate", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["fixture_id"] is not None
    assert data["home_elo"] > 0
    assert data["away_elo"] > 0
    assert data["home_rest_days"] >= 1
    assert data["features_payload"]["horizon"] == "T-2h"
    assert "form" in data["features_payload"]
    assert "tactics" in data["features_payload"]


def test_generate_snapshot_future_cutoff_fails_400():
    future_time = datetime.now(timezone.utc) + timedelta(hours=24)

    payload = {
        "fixture_id": "fix-pl-001",
        "data_cutoff_at": future_time.isoformat(),
        "horizon": "FUTURE_ERROR",
    }

    response = client.post("/api/v1/features/snapshots/generate", json=payload)
    assert response.status_code == 400
    assert "future" in response.json()["detail"].lower()


def test_get_latest_snapshot_fallback_endpoint():
    response = client.get("/api/v1/features/snapshots/fix-pl-001")
    assert response.status_code == 200

    data = response.json()
    assert data["home_elo"] > 0
    assert data["away_elo"] > 0
    assert data["data_coverage_score"] > 0.0
    assert "form" in data["features_payload"]


def test_generate_snapshot_persists_to_db():
    from football_engine.db.session import SessionLocal
    from football_engine.db.models import Competition, Team, Fixture as DBFixture
    from sqlalchemy import select
    import uuid

    with SessionLocal() as db:
        comp = db.scalars(select(Competition).where(Competition.code == "PL")).first()
        if not comp:
            comp = Competition(code="PL", name="Premier League", country="England", tier=1)
            db.add(comp)
            db.flush()

        h = db.scalars(select(Team).where(Team.canonical_name == "Arsenal FC")).first()
        if not h:
            h = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
            db.add(h)
            db.flush()

        a = db.scalars(select(Team).where(Team.canonical_name == "Chelsea FC")).first()
        if not a:
            a = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
            db.add(a)
            db.flush()

        fix = DBFixture(
            competition_id=comp.id,
            season=2026,
            kickoff_time=datetime(2026, 11, 28, 17, 30, tzinfo=timezone.utc),
            status="SCHEDULED",
            home_team_id=h.id,
            away_team_id=a.id,
        )
        db.add(fix)
        db.commit()
        fix_id = str(fix.id)

    payload = {
        "fixture_id": fix_id,
        "horizon": "T-24h",
    }
    post_res = client.post("/api/v1/features/snapshots/generate", json=payload)
    assert post_res.status_code == 200
    created_id = post_res.json()["id"]

    # Now fetch latest snapshot from GET endpoint
    get_res = client.get(f"/api/v1/features/snapshots/{fix_id}")
    assert get_res.status_code == 200
    assert get_res.json()["id"] == created_id
    assert get_res.json()["fixture_id"] == fix_id
