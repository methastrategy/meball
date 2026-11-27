"""Unit and integration tests for PostgreSQL/SQLAlchemy warehouse models and integrity constraints."""

from datetime import datetime, timedelta, timezone
import uuid
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from football_engine.db.models import (
    Base,
    Competition,
    Team,
    ProviderEntityMap,
    Fixture,
    FixtureResult,
    FeatureSnapshot,
    Prediction,
    PredictionEvaluation,
)


@pytest.fixture
def db_session():
    # Use SQLite in-memory with foreign keys enabled
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    
    # Enable foreign keys for SQLite
    from sqlalchemy import event
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def test_competition_and_teams_creation(db_session: Session):
    comp = Competition(code="PL", name="Premier League", country="England", tier=1)
    home = Team(canonical_name="Arsenal FC", short_name="Arsenal", country="England", venue_name="Emirates Stadium")
    away = Team(canonical_name="Chelsea FC", short_name="Chelsea", country="England", venue_name="Stamford Bridge")

    db_session.add_all([comp, home, away])
    db_session.commit()

    assert comp.id is not None
    assert home.id is not None
    assert away.id is not None
    assert comp.code == "PL"


def test_fixture_creation_and_different_teams_constraint(db_session: Session):
    comp = Competition(code="PL", name="Premier League", country="England", tier=1)
    home = Team(canonical_name="Arsenal FC", short_name="Arsenal", country="England")
    away = Team(canonical_name="Chelsea FC", short_name="Chelsea", country="England")
    db_session.add_all([comp, home, away])
    db_session.commit()

    now = datetime.now(timezone.utc)
    fixture = Fixture(
        competition_id=comp.id,
        season=2026,
        matchday=13,
        kickoff_time=now + timedelta(days=1),
        status="SCHEDULED",
        home_team_id=home.id,
        away_team_id=away.id,
    )
    db_session.add(fixture)
    db_session.commit()

    assert fixture.id is not None
    assert fixture.home_team.canonical_name == "Arsenal FC"
    assert fixture.away_team.canonical_name == "Chelsea FC"
    assert fixture.competition.name == "Premier League"

    # Test constraint: home_team_id != away_team_id
    invalid_fixture = Fixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=now,
        home_team_id=home.id,
        away_team_id=home.id,  # Same team!
    )
    db_session.add(invalid_fixture)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_fixture_results_constraints(db_session: Session):
    comp = Competition(code="PL", name="Premier League", country="England")
    home = Team(canonical_name="Liverpool FC", short_name="Liverpool", country="England")
    away = Team(canonical_name="Man City", short_name="Man City", country="England")
    db_session.add_all([comp, home, away])
    db_session.commit()

    now = datetime.now(timezone.utc)
    fixture = Fixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=now,
        status="FINISHED",
        home_team_id=home.id,
        away_team_id=away.id,
    )
    db_session.add(fixture)
    db_session.commit()

    # Valid result
    result = FixtureResult(
        fixture_id=fixture.id,
        full_time_home_goals=2,
        full_time_away_goals=1,
        half_time_home_goals=1,
        half_time_away_goals=0,
        home_xg=2.15,
        away_xg=1.05,
    )
    db_session.add(result)
    db_session.commit()

    assert fixture.result is not None
    assert fixture.result.full_time_home_goals == 2

    # Negative goals constraint test
    bad_result = FixtureResult(
        fixture_id=fixture.id,
        full_time_home_goals=-1,  # Invalid
        full_time_away_goals=0,
    )
    db_session.merge(bad_result)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_feature_snapshot_and_temporal_integrity(db_session: Session):
    comp = Competition(code="PL", name="Premier League", country="England")
    home = Team(canonical_name="Team A", short_name="TMA", country="England")
    away = Team(canonical_name="Team B", short_name="TMB", country="England")
    db_session.add_all([comp, home, away])
    db_session.commit()

    now = datetime.now(timezone.utc)
    fixture = Fixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=now + timedelta(days=2),
        home_team_id=home.id,
        away_team_id=away.id,
    )
    db_session.add(fixture)
    db_session.commit()

    # Valid snapshot: cutoff <= effective_from
    cutoff = now - timedelta(hours=2)
    snapshot = FeatureSnapshot(
        fixture_id=fixture.id,
        observed_at=now,
        effective_from=now,
        data_cutoff_at=cutoff,
        home_elo=1600.0,
        away_elo=1550.0,
        home_attack=1.2,
        home_defense=0.9,
        away_attack=1.1,
        away_defense=1.0,
        home_rest_days=6,
        away_rest_days=4,
        lineup_status="PROBABLE",
        features_payload={"injuries": []},
    )
    db_session.add(snapshot)
    db_session.commit()
    assert snapshot.id is not None

    # Invalid snapshot: cutoff > effective_from (future leakage violation!)
    future_cutoff = now + timedelta(days=5)
    invalid_snapshot = FeatureSnapshot(
        fixture_id=fixture.id,
        observed_at=now,
        effective_from=now,
        data_cutoff_at=future_cutoff,
        home_elo=1600.0,
        away_elo=1550.0,
        home_attack=1.0,
        home_defense=1.0,
        away_attack=1.0,
        away_defense=1.0,
        home_rest_days=5,
        away_rest_days=5,
        features_payload={},
    )
    db_session.add(invalid_snapshot)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_prediction_mathematical_constraints(db_session: Session):
    comp = Competition(code="PL", name="Premier League", country="England")
    home = Team(canonical_name="Team A", short_name="TMA", country="England")
    away = Team(canonical_name="Team B", short_name="TMB", country="England")
    db_session.add_all([comp, home, away])
    db_session.commit()

    now = datetime.now(timezone.utc)
    fixture = Fixture(
        competition_id=comp.id,
        season=2026,
        kickoff_time=now + timedelta(days=1),
        home_team_id=home.id,
        away_team_id=away.id,
    )
    db_session.add(fixture)
    db_session.commit()

    snapshot = FeatureSnapshot(
        fixture_id=fixture.id,
        observed_at=now,
        effective_from=now,
        data_cutoff_at=now,
        home_elo=1550.0,
        away_elo=1500.0,
        home_attack=1.0,
        home_defense=1.0,
        away_attack=1.0,
        away_defense=1.0,
        home_rest_days=7,
        away_rest_days=7,
        features_payload={},
    )
    db_session.add(snapshot)
    db_session.commit()

    # Valid Prediction: Probabilities sum to 1.0 within tolerance
    pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now,
        home_win_prob=0.52,
        draw_prob=0.28,
        away_win_prob=0.20,
        expected_home_goals=1.65,
        expected_away_goals=0.95,
        score_matrix={"1-0": 0.15},
        data_quality_score=0.95,
    )
    db_session.add(pred)
    db_session.commit()
    assert pred.id is not None

    # Invalid: Probabilities do not sum to 1.0 (violates chk_pred_prob_sum_one)
    invalid_pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now,
        home_win_prob=0.70,
        draw_prob=0.40,  # Sum = 1.30!
        away_win_prob=0.20,
        expected_home_goals=1.5,
        expected_away_goals=1.0,
        score_matrix={},
        data_quality_score=0.90,
    )
    db_session.add(invalid_pred)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Invalid: data_cutoff_at > predicted_at (violates chk_pred_cutoff_le_predicted)
    invalid_cutoff_pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now + timedelta(hours=1),
        home_win_prob=0.50,
        draw_prob=0.30,
        away_win_prob=0.20,
        expected_home_goals=1.5,
        expected_away_goals=1.0,
        score_matrix={},
        data_quality_score=0.90,
    )
    db_session.add(invalid_cutoff_pred)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Valid: Abstained Prediction with NULL probabilities and valid reason
    abstain_pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now,
        home_win_prob=None,
        draw_prob=None,
        away_win_prob=None,
        expected_home_goals=None,
        expected_away_goals=None,
        score_matrix=None,
        data_quality_score=0.25,
        is_abstain=True,
        abstain_reason="Data coverage score (0.25) below threshold",
    )
    db_session.add(abstain_pred)
    db_session.commit()
    assert abstain_pred.id is not None
    assert abstain_pred.is_abstain is True

    # Invalid: Abstained Prediction missing abstain_reason
    bad_abstain = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now,
        home_win_prob=None,
        draw_prob=None,
        away_win_prob=None,
        expected_home_goals=None,
        expected_away_goals=None,
        score_matrix=None,
        data_quality_score=0.25,
        is_abstain=True,
        abstain_reason=None,  # Missing reason!
    )
    db_session.add(bad_abstain)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Invalid: Active Prediction (is_abstain=False) with NULL probabilities
    active_null_pred = Prediction(
        fixture_id=fixture.id,
        feature_snapshot_id=snapshot.id,
        model_version="dixon_coles_v1",
        predicted_at=now,
        data_cutoff_at=now,
        home_win_prob=None,  # Null on active prediction!
        draw_prob=None,
        away_win_prob=None,
        expected_home_goals=1.5,
        expected_away_goals=1.0,
        score_matrix={"1-0": 0.1},
        data_quality_score=0.90,
        is_abstain=False,
    )
    db_session.add(active_null_pred)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_provider_entity_map_unique_constraint(db_session: Session):
    canon_id = uuid.uuid4()
    mapping = ProviderEntityMap(
        provider_name="api_football",
        entity_type="team",
        provider_id="42",
        canonical_id=canon_id,
    )
    db_session.add(mapping)
    db_session.commit()

    # Duplicate mapping must raise IntegrityError
    dup = ProviderEntityMap(
        provider_name="api_football",
        entity_type="team",
        provider_id="42",
        canonical_id=uuid.uuid4(),
    )
    db_session.add(dup)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
