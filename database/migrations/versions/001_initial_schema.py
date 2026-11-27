"""001_initial_schema

Revision ID: 001_initial
Revises: 
Create Date: 2026-11-27 22:50:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Competitions
    op.create_table(
        "competitions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("country", sa.String(length=64), nullable=False),
        sa.Column("tier", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_competitions_code", "competitions", ["code"], unique=True)

    # Teams
    op.create_table(
        "teams",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("canonical_name", sa.String(length=128), nullable=False),
        sa.Column("short_name", sa.String(length=32), nullable=False),
        sa.Column("country", sa.String(length=64), nullable=False),
        sa.Column("founded_year", sa.Integer(), nullable=True),
        sa.Column("venue_name", sa.String(length=128), nullable=True),
        sa.Column("logo_url", sa.String(length=256), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_teams_canonical_name", "teams", ["canonical_name"])

    # Provider entity map
    op.create_table(
        "provider_entity_map",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("provider_name", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("provider_id", sa.String(length=128), nullable=False),
        sa.Column("canonical_id", sa.Uuid(), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider_name", "entity_type", "provider_id", name="uq_provider_entity"),
    )
    op.create_index("ix_provider_entity_map_canonical_id", "provider_entity_map", ["canonical_id"])

    # Fixtures
    op.create_table(
        "fixtures",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("competition_id", sa.Uuid(), nullable=False),
        sa.Column("season", sa.Integer(), nullable=False),
        sa.Column("matchday", sa.Integer(), nullable=True),
        sa.Column("kickoff_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="SCHEDULED"),
        sa.Column("home_team_id", sa.Uuid(), nullable=False),
        sa.Column("away_team_id", sa.Uuid(), nullable=False),
        sa.Column("venue_name", sa.String(length=128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("home_team_id != away_team_id", name="chk_fixtures_different_teams"),
        sa.ForeignKeyConstraint(["away_team_id"], ["teams.id"]),
        sa.ForeignKeyConstraint(["competition_id"], ["competitions.id"]),
        sa.ForeignKeyConstraint(["home_team_id"], ["teams.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_fixtures_competition_id", "fixtures", ["competition_id"])
    op.create_index("ix_fixtures_home_team_id", "fixtures", ["home_team_id"])
    op.create_index("ix_fixtures_away_team_id", "fixtures", ["away_team_id"])
    op.create_index("ix_fixtures_kickoff_time", "fixtures", ["kickoff_time"])
    op.create_index("ix_fixtures_status", "fixtures", ["status"])
    op.create_index("idx_fixtures_kickoff_status", "fixtures", ["kickoff_time", "status"])

    # Fixture results
    op.create_table(
        "fixture_results",
        sa.Column("fixture_id", sa.Uuid(), nullable=False),
        sa.Column("full_time_home_goals", sa.Integer(), nullable=False),
        sa.Column("full_time_away_goals", sa.Integer(), nullable=False),
        sa.Column("half_time_home_goals", sa.Integer(), nullable=True),
        sa.Column("half_time_away_goals", sa.Integer(), nullable=True),
        sa.Column("home_xg", sa.Float(), nullable=True),
        sa.Column("away_xg", sa.Float(), nullable=True),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("full_time_home_goals >= 0", name="chk_results_ft_home_nonneg"),
        sa.CheckConstraint("full_time_away_goals >= 0", name="chk_results_ft_away_nonneg"),
        sa.CheckConstraint("half_time_home_goals IS NULL OR half_time_home_goals >= 0", name="chk_results_ht_home_nonneg"),
        sa.CheckConstraint("half_time_away_goals IS NULL OR half_time_away_goals >= 0", name="chk_results_ht_away_nonneg"),
        sa.ForeignKeyConstraint(["fixture_id"], ["fixtures.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("fixture_id"),
    )

    # Feature snapshots
    op.create_table(
        "feature_snapshots",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("fixture_id", sa.Uuid(), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_cutoff_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("home_elo", sa.Float(), nullable=False),
        sa.Column("away_elo", sa.Float(), nullable=False),
        sa.Column("home_attack", sa.Float(), nullable=False),
        sa.Column("home_defense", sa.Float(), nullable=False),
        sa.Column("away_attack", sa.Float(), nullable=False),
        sa.Column("away_defense", sa.Float(), nullable=False),
        sa.Column("home_rest_days", sa.Integer(), nullable=False),
        sa.Column("away_rest_days", sa.Integer(), nullable=False),
        sa.Column("lineup_status", sa.String(length=32), nullable=False, server_default="PREDICTED"),
        sa.Column("features_payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("data_cutoff_at <= effective_from", name="chk_snapshots_cutoff_le_effective"),
        sa.ForeignKeyConstraint(["fixture_id"], ["fixtures.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_feature_snapshots_fixture_id", "feature_snapshots", ["fixture_id"])
    op.create_index("idx_snapshots_fixture_cutoff", "feature_snapshots", ["fixture_id", "data_cutoff_at"])

    # Predictions
    op.create_table(
        "predictions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("fixture_id", sa.Uuid(), nullable=False),
        sa.Column("feature_snapshot_id", sa.Uuid(), nullable=False),
        sa.Column("model_version", sa.String(length=64), nullable=False),
        sa.Column("prediction_type", sa.String(length=32), nullable=False, server_default="FOOTBALL_ONLY"),
        sa.Column("predicted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_cutoff_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("effective_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("home_win_prob", sa.Float(), nullable=True),
        sa.Column("draw_prob", sa.Float(), nullable=True),
        sa.Column("away_win_prob", sa.Float(), nullable=True),
        sa.Column("expected_home_goals", sa.Float(), nullable=True),
        sa.Column("expected_away_goals", sa.Float(), nullable=True),
        sa.Column("score_matrix", sa.JSON(), nullable=True),
        sa.Column("data_quality_score", sa.Float(), nullable=False),
        sa.Column("is_abstain", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("abstain_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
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
        sa.CheckConstraint("data_cutoff_at <= predicted_at", name="chk_pred_cutoff_le_predicted"),
        sa.CheckConstraint("data_quality_score >= 0.0 AND data_quality_score <= 1.0", name="chk_pred_data_quality_range"),
        sa.ForeignKeyConstraint(["feature_snapshot_id"], ["feature_snapshots.id"]),
        sa.ForeignKeyConstraint(["fixture_id"], ["fixtures.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_predictions_fixture_id", "predictions", ["fixture_id"])
    op.create_index("ix_predictions_feature_snapshot_id", "predictions", ["feature_snapshot_id"])
    op.create_index("ix_predictions_model_version", "predictions", ["model_version"])
    op.create_index("idx_predictions_fixture_cutoff", "predictions", ["fixture_id", "data_cutoff_at"])

    # Prediction evaluations
    op.create_table(
        "prediction_evaluations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("prediction_id", sa.Uuid(), nullable=False),
        sa.Column("fixture_id", sa.Uuid(), nullable=False),
        sa.Column("brier_score", sa.Float(), nullable=False),
        sa.Column("ranked_probability_score", sa.Float(), nullable=False),
        sa.Column("log_loss", sa.Float(), nullable=False),
        sa.Column("outcome_correct", sa.Boolean(), nullable=False),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["fixture_id"], ["fixtures.id"]),
        sa.ForeignKeyConstraint(["prediction_id"], ["predictions.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_prediction_evaluations_prediction_id", "prediction_evaluations", ["prediction_id"])
    op.create_index("ix_prediction_evaluations_fixture_id", "prediction_evaluations", ["fixture_id"])


def downgrade() -> None:
    op.drop_table("prediction_evaluations")
    op.drop_table("predictions")
    op.drop_table("feature_snapshots")
    op.drop_table("fixture_results")
    op.drop_table("fixtures")
    op.drop_table("provider_entity_map")
    op.drop_table("teams")
    op.drop_table("competitions")
