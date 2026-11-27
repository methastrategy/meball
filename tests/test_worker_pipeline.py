"""Tests for worker background tasks and automated scheduler pipeline."""

from datetime import date, datetime, timedelta, timezone
import math
import uuid
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from apps.worker.scheduler import WorkerScheduler
from apps.worker.tasks import (
    generate_pre_match_snapshot_job,
    poll_upcoming_fixtures_job,
    reconcile_final_results_job,
)
from football_engine.contracts.models import (
    Fixture as ContractFixture,
    FixtureResult as ContractResult,
    FixtureStatus,
    League as ContractLeague,
    Team as ContractTeam,
)
from football_engine.db.models import (
    Base,
    Competition,
    FeatureSnapshot,
    Fixture as DBFixture,
    FixtureResult as DBFixtureResult,
    Prediction,
    PredictionEvaluation,
    ProviderEntityMap,
    Team,
)
from football_engine.providers.sandbox import SandboxFootballProvider


@pytest.fixture
def test_db_session():
    """In-memory SQLite session with foreign key constraints enabled."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    
    from sqlalchemy import event
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session, TestingSessionLocal
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.mark.asyncio
async def test_poll_upcoming_fixtures_job(test_db_session):
    session, _ = test_db_session
    provider = SandboxFootballProvider()

    res = await poll_upcoming_fixtures_job(
        provider=provider,
        session=session,
        start_date=date(2026, 11, 28),
        days_ahead=2,
    )

    assert res["polled"] > 0
    assert res["created"] > 0

    # Verify records created in database
    competitions = session.scalars(select(Competition)).all()
    teams = session.scalars(select(Team)).all()
    fixtures = session.scalars(select(DBFixture)).all()

    assert len(competitions) >= 1
    assert len(teams) >= 2
    assert len(fixtures) >= 1

    # Test idempotency: re-running polling updates rather than duplicates
    res_second_run = await poll_upcoming_fixtures_job(
        provider=provider,
        session=session,
        start_date=date(2026, 11, 28),
        days_ahead=2,
    )
    assert res_second_run["created"] == 0
    assert res_second_run["updated"] > 0


def test_generate_pre_match_snapshot_job(test_db_session):
    session, _ = test_db_session

    # Seed competition and teams
    comp = Competition(code="PL", name="Premier League", country="England", tier=1)
    home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
    away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
    session.add_all([comp, home, away])
    session.flush()

    kickoff = datetime(2026, 11, 29, 15, 0, tzinfo=timezone.utc)
    fixture = DBFixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=kickoff,
        status="SCHEDULED",
        home_team_id=home.id,
        away_team_id=away.id,
    )
    session.add(fixture)
    session.commit()

    # Generate T-24h pre-match snapshot
    cutoff = kickoff - timedelta(hours=24)
    res = generate_pre_match_snapshot_job(
        session=session,
        fixture_id=fixture.id,
        horizon_name="T-24h",
        data_cutoff_at=cutoff,
    )

    assert res["status"] == "CREATED"
    assert res["horizon"] == "T-24h"

    # Verify snapshot and prediction created in database
    db_snap = session.get(FeatureSnapshot, uuid.UUID(res["snapshot_id"]))
    assert db_snap is not None
    assert db_snap.fixture_id == fixture.id
    assert db_snap.data_cutoff_at <= db_snap.effective_from

    db_pred = session.get(Prediction, uuid.UUID(res["prediction_id"]))
    assert db_pred is not None
    assert db_pred.feature_snapshot_id == db_snap.id
    assert not db_pred.is_abstain
    # 1X2 Probabilities sum to 1.0
    prob_sum = db_pred.home_win_prob + db_pred.draw_prob + db_pred.away_win_prob
    assert math.isclose(prob_sum, 1.0, abs_tol=1e-4)

    # Test idempotency: re-running identical horizon returns ALREADY_EXISTS
    dup_res = generate_pre_match_snapshot_job(
        session=session,
        fixture_id=fixture.id,
        horizon_name="T-24h",
        data_cutoff_at=cutoff,
    )
    assert dup_res["status"] == "ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_reconcile_final_results_job(test_db_session):
    session, _ = test_db_session

    # Seed finished match and prediction
    comp = Competition(code="PL", name="Premier League", country="England", tier=1)
    home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
    away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
    session.add_all([comp, home, away])
    session.flush()

    kickoff = datetime(2026, 11, 27, 15, 0, tzinfo=timezone.utc)
    fixture = DBFixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=kickoff,
        status="LIVE",  # Will be transitioned to FINISHED
        home_team_id=home.id,
        away_team_id=away.id,
    )
    session.add(fixture)
    session.flush()

    # Map to provider ID "fix_001"
    emap = ProviderEntityMap(
        provider_name="api_football",
        entity_type="fixture",
        provider_id="fix_001",
        canonical_id=fixture.id,
        observed_at=kickoff,
    )
    session.add(emap)

    # Add snapshot & prediction
    snap = FeatureSnapshot(
        fixture_id=fixture.id,
        observed_at=kickoff - timedelta(hours=1),
        effective_from=kickoff - timedelta(hours=1),
        data_cutoff_at=kickoff - timedelta(hours=1),
        home_elo=1700.0,
        away_elo=1650.0,
        home_attack=1.2,
        home_defense=0.9,
        away_attack=1.1,
        away_defense=1.0,
        home_rest_days=6,
        away_rest_days=6,
        lineup_status="CONFIRMED",
        features_payload={},
    )
    session.add(snap)
    session.flush()

    pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snap.id,
        model_version="v1.1-test",
        prediction_type="FOOTBALL_ONLY",
        predicted_at=kickoff - timedelta(hours=1),
        data_cutoff_at=kickoff - timedelta(hours=1),
        effective_from=kickoff - timedelta(hours=1),
        home_win_prob=0.55,
        draw_prob=0.25,
        away_win_prob=0.20,
        expected_home_goals=1.65,
        expected_away_goals=1.05,
        score_matrix={"scores": []},
        data_quality_score=0.95,
        is_abstain=False,
    )
    session.add(pred)
    session.commit()

    # Create mock provider with finished result (2-1 to Home)
    class MockProvider:
        async def get_fixture_details(self, fixture_id: str):
            return ContractFixture(
                id=fixture_id,
                league=ContractLeague(id="PL", name="Premier League", country="England", season=2026),
                home_team=ContractTeam(id="h", name="Arsenal", short_name="ARS", country="England"),
                away_team=ContractTeam(id="a", name="Chelsea", short_name="CHE", country="England"),
                kickoff_time=kickoff,
                status=FixtureStatus.FINISHED,
                result=ContractResult(
                    home_goals=2,
                    away_goals=1,
                    half_time_home=1,
                    half_time_away=0,
                    home_xg=1.8,
                    away_xg=0.9,
                ),
            )

    rec_res = await reconcile_final_results_job(
        provider=MockProvider(),
        session=session,
        lookback_hours=48,
        as_of_time=kickoff + timedelta(hours=3),
    )

    assert rec_res["fixtures_reconciled"] == 1
    assert rec_res["predictions_evaluated"] == 1

    # Verify fixture status updated to FINISHED
    updated_fix = session.get(DBFixture, fixture.id)
    assert updated_fix.status == "FINISHED"

    # Verify prediction evaluation stored with valid Brier, RPS, and Log Loss
    eval_stmt = select(PredictionEvaluation).where(PredictionEvaluation.prediction_id == pred.id)
    eval_record = session.scalars(eval_stmt).first()
    assert eval_record is not None
    assert eval_record.outcome_correct is True  # Home win predicted with max probability (0.55) and realized
    assert eval_record.brier_score > 0.0
    assert eval_record.ranked_probability_score > 0.0
    assert eval_record.log_loss > 0.0


@pytest.mark.asyncio
async def test_worker_scheduler_cadence_and_horizon_triggering(test_db_session):
    _, session_factory = test_db_session

    with session_factory() as session:
        comp = Competition(code="PL", name="Premier League", country="England", tier=1)
        home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
        away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
        session.add_all([comp, home, away])
        session.flush()

        # Fixture kicking off in 5 hours (should trigger T-24h and T-6h snapshots)
        now_test = datetime(2026, 11, 28, 10, 0, tzinfo=timezone.utc)
        kickoff = now_test + timedelta(hours=5)

        fixture = DBFixture(
            competition_id=comp.id,
            season=2026,
            kickoff_time=kickoff,
            status="SCHEDULED",
            home_team_id=home.id,
            away_team_id=away.id,
        )
        session.add(fixture)
        session.commit()

    provider = SandboxFootballProvider()
    scheduler = WorkerScheduler(
        session_factory=session_factory,
        provider=provider,
        fixture_poll_interval_seconds=3600,
        snapshot_check_interval_seconds=900,
        reconciliation_interval_seconds=900,
    )

    # Execute due tasks at now_test
    step_results = await scheduler.execute_due_tasks(as_of_time=now_test)

    assert step_results["fixture_polling"] is not None
    # Match is in 5h <= 24h and 5h <= 6h -> should trigger T-24h and T-6h snapshots
    snaps_generated = step_results["snapshots_generated"]
    assert len(snaps_generated) >= 2
    horizons = [s["horizon"] for s in snaps_generated]
    assert "T-24h" in horizons
    assert "T-6h" in horizons


@pytest.mark.asyncio
async def test_worker_scheduler_confirmed_lineup_horizon(test_db_session):
    _, session_factory = test_db_session

    with session_factory() as session:
        comp = Competition(code="PL", name="Premier League", country="England", tier=1)
        home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
        away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
        session.add_all([comp, home, away])
        session.flush()

        # Fixture kicking off in 35 minutes (within 45m CONFIRMED_LINEUP window)
        now_test = datetime(2026, 11, 28, 14, 25, tzinfo=timezone.utc)
        kickoff = now_test + timedelta(minutes=35)

        fixture = DBFixture(
            competition_id=comp.id,
            season=2026,
            kickoff_time=kickoff,
            status="SCHEDULED",
            home_team_id=home.id,
            away_team_id=away.id,
        )
        session.add(fixture)
        session.commit()
        fixture_id = fixture.id

    provider = SandboxFootballProvider()
    scheduler = WorkerScheduler(session_factory=session_factory, provider=provider)
    step_results = await scheduler.execute_due_tasks(as_of_time=now_test)

    snaps_generated = step_results["snapshots_generated"]
    horizons = [s["horizon"] for s in snaps_generated]
    assert "CONFIRMED_LINEUP" in horizons

    with session_factory() as session:
        # Verify that snapshot created for CONFIRMED_LINEUP has LineupStatus.CONFIRMED
        snap_stmt = select(FeatureSnapshot).where(FeatureSnapshot.fixture_id == fixture_id)
        snaps = session.scalars(snap_stmt).all()
        confirmed_snap = next(s for s in snaps if s.features_payload.get("horizon") == "CONFIRMED_LINEUP")
        assert confirmed_snap.lineup_status == "CONFIRMED"


@pytest.mark.asyncio
async def test_worker_scheduler_rescheduled_fixture_generates_fresh_snapshot(test_db_session):
    _, session_factory = test_db_session

    with session_factory() as session:
        comp = Competition(code="PL", name="Premier League", country="England", tier=1)
        home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
        away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
        session.add_all([comp, home, away])
        session.flush()

        # Original kickoff: Nov 28 at 15:00
        original_kickoff = datetime(2026, 11, 28, 15, 0, tzinfo=timezone.utc)
        fixture = DBFixture(
            competition_id=comp.id,
            season=2026,
            kickoff_time=original_kickoff,
            status="SCHEDULED",
            home_team_id=home.id,
            away_team_id=away.id,
        )
        session.add(fixture)
        session.commit()
        fixture_id = fixture.id

    provider = SandboxFootballProvider()
    scheduler = WorkerScheduler(session_factory=session_factory, provider=provider)

    # 1. Trigger T-24h for original kickoff on Nov 27 15:00
    t24_time_orig = original_kickoff - timedelta(hours=24)
    res_orig = await scheduler.execute_due_tasks(as_of_time=t24_time_orig)
    orig_snaps = res_orig["snapshots_generated"]
    assert any(s["horizon"] == "T-24h" for s in orig_snaps)

    # 2. Reschedule fixture to Dec 2 at 15:00
    rescheduled_kickoff = datetime(2026, 12, 2, 15, 0, tzinfo=timezone.utc)
    with session_factory() as session:
        fix = session.get(DBFixture, fixture_id)
        fix.kickoff_time = rescheduled_kickoff
        session.commit()

    # 3. On Dec 1 at 15:00 (T-24h for new kickoff), execute scheduler
    t24_time_new = rescheduled_kickoff - timedelta(hours=24)
    res_rescheduled = await scheduler.execute_due_tasks(as_of_time=t24_time_new)
    new_snaps = res_rescheduled["snapshots_generated"]

    # Scheduler MUST generate fresh T-24h snapshot for the rescheduled kickoff
    assert any(s["horizon"] == "T-24h" for s in new_snaps)

    with session_factory() as session:
        all_snaps = session.scalars(select(FeatureSnapshot).where(FeatureSnapshot.fixture_id == fixture_id)).all()
        # The old snapshot for original kickoff should be marked superseded
        old_snaps = [s for s in all_snaps if s.features_payload.get("target_kickoff") == original_kickoff.isoformat()]
        assert all(s.features_payload.get("is_superseded") is True for s in old_snaps)


def test_generate_pre_match_snapshot_explicit_empty_history_abstains(test_db_session):
    session, _ = test_db_session

    comp = Competition(code="PL", name="Premier League", country="England", tier=1)
    home = Team(canonical_name="Arsenal FC", short_name="ARS", country="England")
    away = Team(canonical_name="Chelsea FC", short_name="CHE", country="England")
    session.add_all([comp, home, away])
    session.flush()

    kickoff = datetime(2026, 11, 29, 15, 0, tzinfo=timezone.utc)
    fixture = DBFixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=kickoff,
        status="SCHEDULED",
        home_team_id=home.id,
        away_team_id=away.id,
    )
    session.add(fixture)
    session.commit()

    # Explicitly pass empty lists for history (zero data coverage -> must ABSTAIN)
    cutoff = kickoff - timedelta(hours=24)
    res = generate_pre_match_snapshot_job(
        session=session,
        fixture_id=fixture.id,
        horizon_name="T-24h",
        data_cutoff_at=cutoff,
        home_history=[],
        away_history=[],
    )

    assert res["status"] == "CREATED"
    pred = session.get(Prediction, uuid.UUID(res["prediction_id"]))
    assert pred.is_abstain is True
    assert "below 0.50 threshold" in pred.abstain_reason
