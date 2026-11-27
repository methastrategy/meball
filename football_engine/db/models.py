"""SQLAlchemy 2.0 ORM models for meBall quantitative data warehouse.
Strict point-in-time provenance and mathematical integrity constraints.
"""

from __future__ import annotations
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Competition(Base):
    __tablename__ = "competitions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    country: Mapped[str] = mapped_column(String(64), nullable=False)
    tier: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    fixtures: Mapped[List[Fixture]] = relationship("Fixture", back_populates="competition")


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    canonical_name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    short_name: Mapped[str] = mapped_column(String(32), nullable=False)
    country: Mapped[str] = mapped_column(String(64), nullable=False)
    founded_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    venue_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    logo_url: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    home_fixtures: Mapped[List[Fixture]] = relationship(
        "Fixture", foreign_keys="Fixture.home_team_id", back_populates="home_team"
    )
    away_fixtures: Mapped[List[Fixture]] = relationship(
        "Fixture", foreign_keys="Fixture.away_team_id", back_populates="away_team"
    )


class ProviderEntityMap(Base):
    __tablename__ = "provider_entity_map"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider_name: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    provider_id: Mapped[str] = mapped_column(String(128), nullable=False)
    canonical_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("provider_name", "entity_type", "provider_id", name="uq_provider_entity"),
    )


class Fixture(Base):
    __tablename__ = "fixtures"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    competition_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("competitions.id"), nullable=False, index=True
    )
    season: Mapped[int] = mapped_column(Integer, nullable=False)
    matchday: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    kickoff_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="SCHEDULED", nullable=False, index=True)
    home_team_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("teams.id"), nullable=False, index=True
    )
    away_team_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("teams.id"), nullable=False, index=True
    )
    venue_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    competition: Mapped[Competition] = relationship("Competition", back_populates="fixtures")
    home_team: Mapped[Team] = relationship("Team", foreign_keys=[home_team_id], back_populates="home_fixtures")
    away_team: Mapped[Team] = relationship("Team", foreign_keys=[away_team_id], back_populates="away_fixtures")
    result: Mapped[Optional[FixtureResult]] = relationship(
        "FixtureResult", back_populates="fixture", uselist=False, cascade="all, delete-orphan"
    )
    feature_snapshots: Mapped[List[FeatureSnapshot]] = relationship("FeatureSnapshot", back_populates="fixture")
    predictions: Mapped[List[Prediction]] = relationship("Prediction", back_populates="fixture")

    __table_args__ = (
        CheckConstraint("home_team_id != away_team_id", name="chk_fixtures_different_teams"),
        Index("idx_fixtures_kickoff_status", "kickoff_time", "status"),
    )


class FixtureResult(Base):
    __tablename__ = "fixture_results"

    fixture_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("fixtures.id", ondelete="CASCADE"), primary_key=True
    )
    full_time_home_goals: Mapped[int] = mapped_column(Integer, nullable=False)
    full_time_away_goals: Mapped[int] = mapped_column(Integer, nullable=False)
    half_time_home_goals: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    half_time_away_goals: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    home_xg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    away_xg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    settled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    fixture: Mapped[Fixture] = relationship("Fixture", back_populates="result")

    __table_args__ = (
        CheckConstraint("full_time_home_goals >= 0", name="chk_results_ft_home_nonneg"),
        CheckConstraint("full_time_away_goals >= 0", name="chk_results_ft_away_nonneg"),
        CheckConstraint("half_time_home_goals IS NULL OR half_time_home_goals >= 0", name="chk_results_ht_home_nonneg"),
        CheckConstraint("half_time_away_goals IS NULL OR half_time_away_goals >= 0", name="chk_results_ht_away_nonneg"),
    )


class FeatureSnapshot(Base):
    """
    Point-in-time feature snapshot. Immutable once recorded.
    Guarantees no future leakage during walk-forward backtesting.
    """
    __tablename__ = "feature_snapshots"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    fixture_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("fixtures.id"), nullable=False, index=True
    )
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    data_cutoff_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    home_elo: Mapped[float] = mapped_column(Float, nullable=False)
    away_elo: Mapped[float] = mapped_column(Float, nullable=False)
    home_attack: Mapped[float] = mapped_column(Float, nullable=False)
    home_defense: Mapped[float] = mapped_column(Float, nullable=False)
    away_attack: Mapped[float] = mapped_column(Float, nullable=False)
    away_defense: Mapped[float] = mapped_column(Float, nullable=False)
    home_rest_days: Mapped[int] = mapped_column(Integer, nullable=False)
    away_rest_days: Mapped[int] = mapped_column(Integer, nullable=False)
    lineup_status: Mapped[str] = mapped_column(String(32), default="PREDICTED", nullable=False)
    features_payload: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    fixture: Mapped[Fixture] = relationship("Fixture", back_populates="feature_snapshots")
    predictions: Mapped[List[Prediction]] = relationship("Prediction", back_populates="feature_snapshot")

    @property
    def data_coverage_score(self) -> float:
        """Dynamic accessor for data_coverage_score stored in features_payload."""
        if isinstance(self.features_payload, dict):
            return float(self.features_payload.get("data_coverage_score", 1.0))
        return 1.0

    __table_args__ = (
        CheckConstraint("data_cutoff_at <= effective_from", name="chk_snapshots_cutoff_le_effective"),
        Index("idx_snapshots_fixture_cutoff", "fixture_id", "data_cutoff_at"),
    )


class Prediction(Base):
    """
    Immutable quantitative prediction record.
    Probability sum and range invariants are enforced via strict DB check constraints.
    """
    __tablename__ = "predictions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    fixture_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("fixtures.id"), nullable=False, index=True
    )
    feature_snapshot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("feature_snapshots.id"), nullable=False, index=True
    )
    model_version: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    prediction_type: Mapped[str] = mapped_column(String(32), default="FOOTBALL_ONLY", nullable=False)
    predicted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    data_cutoff_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    home_win_prob: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    draw_prob: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    away_win_prob: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    expected_home_goals: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    expected_away_goals: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    score_matrix: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    data_quality_score: Mapped[float] = mapped_column(Float, nullable=False)
    is_abstain: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    abstain_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    fixture: Mapped[Fixture] = relationship("Fixture", back_populates="predictions")
    feature_snapshot: Mapped[FeatureSnapshot] = relationship("FeatureSnapshot", back_populates="predictions")
    evaluations: Mapped[List[PredictionEvaluation]] = relationship("PredictionEvaluation", back_populates="prediction")

    __table_args__ = (
        CheckConstraint(
            "(is_abstain = TRUE AND abstain_reason IS NOT NULL) OR ("
            "is_abstain = FALSE AND "
            "home_win_prob IS NOT NULL AND home_win_prob >= 0.0 AND home_win_prob <= 1.0 AND "
            "draw_prob IS NOT NULL AND draw_prob >= 0.0 AND draw_prob <= 1.0 AND "
            "away_win_prob IS NOT NULL AND away_win_prob >= 0.0 AND away_win_prob <= 1.0 AND "
            "abs(home_win_prob + draw_prob + away_win_prob - 1.0) < 0.0001 AND "
            "expected_home_goals IS NOT NULL AND expected_home_goals >= 0.0 AND "
            "expected_away_goals IS NOT NULL AND expected_away_goals >= 0.0 AND "
            "score_matrix IS NOT NULL)",
            name="chk_pred_abstain_or_valid_probabilities",
        ),
        CheckConstraint("data_cutoff_at <= predicted_at", name="chk_pred_cutoff_le_predicted"),
        CheckConstraint(
            "data_quality_score >= 0.0 AND data_quality_score <= 1.0",
            name="chk_pred_data_quality_range",
        ),
        Index("idx_predictions_fixture_cutoff", "fixture_id", "data_cutoff_at"),
    )


class PredictionEvaluation(Base):
    """
    Chronological post-match evaluation record.
    Stores strict mathematical accuracy scores (Brier, RPS, Log Loss).
    """
    __tablename__ = "prediction_evaluations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    prediction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("predictions.id"), nullable=False, index=True
    )
    fixture_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("fixtures.id"), nullable=False, index=True
    )
    brier_score: Mapped[float] = mapped_column(Float, nullable=False)
    ranked_probability_score: Mapped[float] = mapped_column(Float, nullable=False)
    log_loss: Mapped[float] = mapped_column(Float, nullable=False)
    outcome_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    prediction: Mapped[Prediction] = relationship("Prediction", back_populates="evaluations")
