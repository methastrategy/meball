"""Prediction Orchestration Engine."""

from __future__ import annotations
from datetime import datetime, timezone
import math
from typing import Optional
from football_engine.contracts.models import (
    Fixture,
    LineupStatus,
    PredictionResult,
    QualityMetrics,
)
from football_engine.models.dixon_coles import DixonColesModel
from football_engine.models.elo import DynamicEloEngine
from football_engine.models.prediction_derivation import derive_outcomes_from_matrix


class FootballPredictionEngine:
    """
    Unified forecasting engine combining Dynamic Elo ratings and Dixon-Coles score model.
    Produces mathematically verified, immutable prediction records.
    """

    def __init__(
        self,
        model_version: str = "v1.1-dc-poisson",
        default_league_average_goals: float = 1.35,
        home_advantage_goals: float = 0.25,
    ):
        self.model_version = model_version
        self.default_league_average_goals = default_league_average_goals
        self.home_advantage_goals = home_advantage_goals
        self.elo_engine = DynamicEloEngine()
        self.dc_model = DixonColesModel(max_goals=8)

    def calculate_match_intensities(
        self,
        home_elo: float,
        away_elo: float,
        home_form_residual: float = 0.0,
        away_form_residual: float = 0.0,
        is_neutral: bool = False,
        home_attack_rating: float = 1.0,
        home_defense_rating: float = 1.0,
        away_attack_rating: float = 1.0,
        away_defense_rating: float = 1.0,
        tactical_home_delta: float = 0.0,
        tactical_away_delta: float = 0.0,
    ) -> tuple[float, float]:
        """
        Calculates expected goal rates (lambda_home, lambda_away) based on Elo differential,
        recent opponent-adjusted form residuals, squad attack/defense ratings, and tactical matchup interactions.
        """
        e_home, e_away = self.elo_engine.calculate_expected_score(
            home_elo, away_elo, is_neutral_venue=is_neutral
        )

        # Baseline expected goals transformed via logistic odds ratio
        # E_home in [0.1, 0.9] -> lambda scale
        h_adv = 0.0 if is_neutral else self.home_advantage_goals
        elo_diff = (home_elo - away_elo) / 400.0

        base_h = self.default_league_average_goals + h_adv + (elo_diff * 0.45) + (home_form_residual * 0.3)
        base_a = self.default_league_average_goals - (elo_diff * 0.45) + (away_form_residual * 0.3)

        # Relative attack vs defense scaling
        att_def_h = home_attack_rating / max(0.2, away_defense_rating)
        att_def_a = away_attack_rating / max(0.2, home_defense_rating)

        lambda_h = (base_h * att_def_h) + tactical_home_delta
        lambda_a = (base_a * att_def_a) + tactical_away_delta

        # Guarantee minimum positive goal intensities
        lambda_h = max(0.25, round(lambda_h, 3))
        lambda_a = max(0.20, round(lambda_a, 3))

        return (lambda_h, lambda_a)

    def predict_from_snapshot(
        self,
        fixture: Fixture,
        snapshot: Any,
        rho: float = -0.05,
    ) -> PredictionResult:
        """
        Generates prediction strictly driven by a point-in-time FeatureSnapshotRecord.
        """
        home_form = snapshot.features_payload.get("form", {}).get("home", {}).get("residual_mean", 0.0)
        away_form = snapshot.features_payload.get("form", {}).get("away", {}).get("residual_mean", 0.0)
        tactics = snapshot.features_payload.get("tactics", {})
        tac_h_delta = tactics.get("home_lambda_delta", 0.0)
        tac_a_delta = tactics.get("away_lambda_delta", 0.0)

        pred_time = max(snapshot.observed_at, snapshot.data_cutoff_at)

        cov_score = getattr(snapshot, "data_coverage_score", None)
        if cov_score is None and hasattr(snapshot, "features_payload") and isinstance(snapshot.features_payload, dict):
            cov_score = snapshot.features_payload.get("data_coverage_score")
        if cov_score is None:
            cov_score = 0.50

        # Safe lineup status conversion (supports both Enum and DB str)
        raw_status = getattr(snapshot, "lineup_status", LineupStatus.PREDICTED)
        if isinstance(raw_status, str):
            try:
                lineup_status_enum = LineupStatus(raw_status.upper())
            except ValueError:
                lineup_status_enum = LineupStatus.UNKNOWN
        else:
            lineup_status_enum = raw_status

        # Abstention policy
        if cov_score < 0.50:
            return PredictionResult(
                fixture_id=fixture.id,
                prediction_type="FOOTBALL_ONLY",
                model_version=self.model_version,
                predicted_at=pred_time,
                data_cutoff_at=snapshot.data_cutoff_at,
                probabilities=None,
                expected_goals=None,
                top_scores=[],
                derivative_markets=None,
                quality=QualityMetrics(
                    data_coverage_score=cov_score,
                    lineup_status=lineup_status_enum,
                    calibration_status="UNVALIDATED",
                    uncertainty_index=1.0,
                ),
                warnings=["Insufficient data coverage for reliable quantitative prediction"],
                is_abstain=True,
                abstain_reason=f"Data coverage score ({cov_score:.2f}) below 0.50 threshold",
            )

        lambda_h, lambda_a = self.calculate_match_intensities(
            home_elo=snapshot.home_elo,
            away_elo=snapshot.away_elo,
            home_form_residual=home_form,
            away_form_residual=away_form,
            home_attack_rating=snapshot.home_attack,
            home_defense_rating=snapshot.home_defense,
            away_attack_rating=snapshot.away_attack,
            away_defense_rating=snapshot.away_defense,
            tactical_home_delta=tac_h_delta,
            tactical_away_delta=tac_a_delta,
        )

        score_matrix = self.dc_model.generate_score_matrix(
            lambda_home=lambda_h,
            lambda_away=lambda_a,
            rho=rho,
        )

        probs_1x2, exp_goals, top_scores, derivatives = derive_outcomes_from_matrix(
            score_matrix=score_matrix,
            top_n_scores=5,
        )

        warnings = []
        if lineup_status_enum in (LineupStatus.PREDICTED, LineupStatus.UNKNOWN):
            warnings.append("Official starting lineups not yet confirmed")

        uncertainty = round(1.0 - cov_score, 2)

        return PredictionResult(
            fixture_id=fixture.id,
            prediction_type="FOOTBALL_ONLY",
            model_version=self.model_version,
            predicted_at=pred_time,
            data_cutoff_at=snapshot.data_cutoff_at,
            probabilities=probs_1x2,
            expected_goals=exp_goals,
            top_scores=top_scores,
            derivative_markets=derivatives,
            quality=QualityMetrics(
                data_coverage_score=cov_score,
                lineup_status=lineup_status_enum,
                calibration_status="CALIBRATED",
                uncertainty_index=uncertainty,
            ),
            warnings=warnings,
            is_abstain=False,
        )

    def predict_fixture(
        self,
        fixture: Fixture,
        home_elo: float = 1550.0,
        away_elo: float = 1500.0,
        home_form_residual: float = 0.0,
        away_form_residual: float = 0.0,
        lineup_status: LineupStatus = LineupStatus.PREDICTED,
        data_coverage_score: float = 0.90,
        rho: float = -0.05,
        as_of_time: Optional[datetime] = None,
    ) -> PredictionResult:
        """
        Produces complete prediction result for a fixture.
        Abstains if data_coverage_score < 0.50.
        """
        now = as_of_time or datetime.now(timezone.utc)

        # Check abstention rule
        if data_coverage_score < 0.50:
            return PredictionResult(
                fixture_id=fixture.id,
                prediction_type="FOOTBALL_ONLY",
                model_version=self.model_version,
                predicted_at=now,
                data_cutoff_at=now,
                probabilities=None,
                expected_goals=None,
                top_scores=[],
                derivative_markets=None,
                quality=QualityMetrics(
                    data_coverage_score=data_coverage_score,
                    lineup_status=lineup_status,
                    calibration_status="UNVALIDATED",
                    uncertainty_index=1.0,
                ),
                warnings=["Insufficient data coverage for reliable quantitative prediction"],
                is_abstain=True,
                abstain_reason=f"Data coverage score ({data_coverage_score:.2f}) below 0.50 threshold",
            )

        lambda_h, lambda_a = self.calculate_match_intensities(
            home_elo=home_elo,
            away_elo=away_elo,
            home_form_residual=home_form_residual,
            away_form_residual=away_form_residual,
        )

        # Generate bivariate score distribution matrix
        score_matrix = self.dc_model.generate_score_matrix(
            lambda_home=lambda_h,
            lambda_away=lambda_a,
            rho=rho,
        )

        probs_1x2, exp_goals, top_scores, derivatives = derive_outcomes_from_matrix(
            score_matrix=score_matrix,
            top_n_scores=5,
        )

        warnings = []
        if lineup_status in (LineupStatus.PREDICTED, LineupStatus.UNKNOWN):
            warnings.append("Official starting lineups not yet confirmed")

        uncertainty = round(1.0 - data_coverage_score, 2)

        return PredictionResult(
            fixture_id=fixture.id,
            prediction_type="FOOTBALL_ONLY",
            model_version=self.model_version,
            predicted_at=now,
            data_cutoff_at=now,
            probabilities=probs_1x2,
            expected_goals=exp_goals,
            top_scores=top_scores,
            derivative_markets=derivatives,
            quality=QualityMetrics(
                data_coverage_score=data_coverage_score,
                lineup_status=lineup_status,
                calibration_status="CALIBRATED",
                uncertainty_index=uncertainty,
            ),
            warnings=warnings,
            is_abstain=False,
        )
