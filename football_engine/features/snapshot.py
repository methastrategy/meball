"""Point-in-time immutable feature snapshot generator with zero lookahead guarantee."""

from __future__ import annotations
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid

from football_engine.contracts.models import LineupStatus
from football_engine.features.form import (
    MatchHistoryEntry,
    MultiWindowFormReport,
    calculate_multi_window_form,
)
from football_engine.features.league_strength import LeagueStrengthEngine
from football_engine.features.player_impact import TeamLineupImpact
from football_engine.features.tactical import (
    TacticalMatchupEngine,
    TacticalMatchupReport,
    TeamTacticalProfile,
)


@dataclass
class FeatureSnapshotRecord:
    """Immutable representation of point-in-time fixture features."""
    id: uuid.UUID
    fixture_id: uuid.UUID
    observed_at: datetime
    effective_from: datetime
    data_cutoff_at: datetime
    home_elo: float
    away_elo: float
    home_attack: float
    home_defense: float
    away_attack: float
    away_defense: float
    home_rest_days: int
    away_rest_days: int
    lineup_status: LineupStatus
    data_coverage_score: float
    features_payload: Dict[str, Any]
    created_at: datetime

    def to_dict(self) -> Dict[str, Any]:
        """Serializes snapshot record to dictionary."""
        return {
            "id": str(self.id),
            "fixture_id": str(self.fixture_id),
            "observed_at": self.observed_at.isoformat(),
            "effective_from": self.effective_from.isoformat(),
            "data_cutoff_at": self.data_cutoff_at.isoformat(),
            "home_elo": self.home_elo,
            "away_elo": self.away_elo,
            "home_attack": self.home_attack,
            "home_defense": self.home_defense,
            "away_attack": self.away_attack,
            "away_defense": self.away_defense,
            "home_rest_days": self.home_rest_days,
            "away_rest_days": self.away_rest_days,
            "lineup_status": self.lineup_status.value,
            "data_coverage_score": self.data_coverage_score,
            "features_payload": self.features_payload,
            "created_at": self.created_at.isoformat(),
        }

    def to_db_model(self):
        """Converts into SQLAlchemy FeatureSnapshot model."""
        from football_engine.db.models import FeatureSnapshot
        return FeatureSnapshot(
            id=self.id,
            fixture_id=self.fixture_id,
            observed_at=self.observed_at,
            effective_from=self.effective_from,
            data_cutoff_at=self.data_cutoff_at,
            home_elo=self.home_elo,
            away_elo=self.away_elo,
            home_attack=self.home_attack,
            home_defense=self.home_defense,
            away_attack=self.away_attack,
            away_defense=self.away_defense,
            home_rest_days=self.home_rest_days,
            away_rest_days=self.away_rest_days,
            lineup_status=self.lineup_status.value,
            features_payload=self.features_payload,
            created_at=self.created_at,
        )


class FeatureSnapshotGenerator:
    """
    Constructs frozen point-in-time feature snapshots.
    Strictly eliminates any data points with timestamps > data_cutoff_at to guarantee
    zero temporal lookahead and prevent backtesting data contamination.
    """

    def __init__(
        self,
        league_engine: Optional[LeagueStrengthEngine] = None,
        tactical_engine: Optional[TacticalMatchupEngine] = None,
    ):
        self.league_engine = league_engine or LeagueStrengthEngine()
        self.tactical_engine = tactical_engine or TacticalMatchupEngine()

    def generate_snapshot(
        self,
        fixture_id: str | uuid.UUID,
        home_team_id: str,
        away_team_id: str,
        kickoff_time: datetime,
        data_cutoff_at: datetime,
        league_id: str = "PL",
        home_history: Optional[List[MatchHistoryEntry]] = None,
        away_history: Optional[List[MatchHistoryEntry]] = None,
        base_home_elo: float = 1500.0,
        base_away_elo: float = 1500.0,
        base_home_attack: float = 1.0,
        base_home_defense: float = 1.0,
        base_away_attack: float = 1.0,
        base_away_defense: float = 1.0,
        home_lineup_impact: Optional[TeamLineupImpact] = None,
        away_lineup_impact: Optional[TeamLineupImpact] = None,
        home_tactics: Optional[TeamTacticalProfile] = None,
        away_tactics: Optional[TeamTacticalProfile] = None,
        lineup_status: Optional[LineupStatus] = None,
        home_league_id: Optional[str] = None,
        away_league_id: Optional[str] = None,
        observed_at: Optional[datetime] = None,
        effective_from: Optional[datetime] = None,
        snapshot_id: Optional[uuid.UUID] = None,
    ) -> FeatureSnapshotRecord:
        """
        Generates an immutable snapshot strictly adhering to data_cutoff_at.
        """
        # Ensure UTC timezone comparability
        if data_cutoff_at.tzinfo is None:
            data_cutoff_at = data_cutoff_at.replace(tzinfo=timezone.utc)
        if kickoff_time.tzinfo is None:
            kickoff_time = kickoff_time.replace(tzinfo=timezone.utc)

        now = observed_at or datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)

        eff_from = effective_from or max(now, data_cutoff_at)
        if eff_from.tzinfo is None:
            eff_from = eff_from.replace(tzinfo=timezone.utc)

        # Enforce temporal invariant: data_cutoff_at <= effective_from
        if data_cutoff_at > eff_from:
            raise ValueError(
                f"Temporal violation: data_cutoff_at ({data_cutoff_at}) cannot be later than effective_from ({eff_from})"
            )

        f_uuid = uuid.UUID(str(fixture_id)) if not isinstance(fixture_id, uuid.UUID) else fixture_id
        s_uuid = snapshot_id or uuid.uuid4()

        home_hist = home_history or []
        away_hist = away_history or []

        # Point-in-time strict filtering for match histories (zero lookahead assertion)
        valid_home_hist = [
            m for m in home_hist
            if (m.match_date if m.match_date.tzinfo else m.match_date.replace(tzinfo=timezone.utc)) <= data_cutoff_at
        ]
        valid_away_hist = [
            m for m in away_hist
            if (m.match_date if m.match_date.tzinfo else m.match_date.replace(tzinfo=timezone.utc)) <= data_cutoff_at
        ]

        # Multi-window form calculations (15, 30, 60, 90 days)
        home_form = calculate_multi_window_form(valid_home_hist, as_of_date=data_cutoff_at)
        away_form = calculate_multi_window_form(valid_away_hist, as_of_date=data_cutoff_at)

        # Rest days calculation based on strictly valid prior matches
        home_rest_days = self._calculate_rest_days(valid_home_hist, kickoff_time, data_cutoff_at)
        away_rest_days = self._calculate_rest_days(valid_away_hist, kickoff_time, data_cutoff_at)

        # League strength offset & tier normalization
        league_profile = self.league_engine.get_league_profile(league_id)
        league_offset = league_profile.elo_offset

        home_lg = home_league_id or league_id
        away_lg = away_league_id or league_id
        home_lg_prof = self.league_engine.get_league_profile(home_lg)
        away_lg_prof = self.league_engine.get_league_profile(away_lg)

        # Cross-league rating normalization if teams belong to different domestic leagues
        adj_home_elo = self.league_engine.normalize_rating_cross_league(
            base_home_elo, source_league_id=home_lg, target_league_id=league_id
        )
        adj_away_elo = self.league_engine.normalize_rating_cross_league(
            base_away_elo, source_league_id=away_lg, target_league_id=league_id
        )

        # Player impact adjustments
        att_delta_h = home_lineup_impact.expected_attack_delta if home_lineup_impact else 0.0
        def_delta_h = home_lineup_impact.expected_defense_delta if home_lineup_impact else 0.0
        att_delta_a = away_lineup_impact.expected_attack_delta if away_lineup_impact else 0.0
        def_delta_a = away_lineup_impact.expected_defense_delta if away_lineup_impact else 0.0

        adj_home_attack = max(0.2, round(base_home_attack + att_delta_h, 4))
        adj_home_defense = max(0.2, round(base_home_defense + def_delta_h, 4))
        adj_away_attack = max(0.2, round(base_away_attack + att_delta_a, 4))
        adj_away_defense = max(0.2, round(base_away_defense + def_delta_a, 4))

        # Overall lineup status determination
        resolved_lineup_status = lineup_status or self._resolve_overall_lineup_status(
            home_lineup_impact, away_lineup_impact
        )

        # Tactical matchup analysis
        h_tac = home_tactics or TeamTacticalProfile(team_id=home_team_id)
        a_tac = away_tactics or TeamTacticalProfile(team_id=away_team_id)
        tactical_report = self.tactical_engine.analyze_matchup(h_tac, a_tac)

        # Data coverage score computation
        coverage_score = self._compute_coverage_score(
            has_home_history=len(valid_home_hist) >= 3,
            has_away_history=len(valid_away_hist) >= 3,
            has_lineups=bool(home_lineup_impact and away_lineup_impact),
            has_tactics=bool(home_tactics and away_tactics),
            lineup_status=resolved_lineup_status,
        )

        # Comprehensive feature payload
        payload: Dict[str, Any] = {
            "version": "1.0-pit",
            "data_coverage_score": coverage_score,
            "target_kickoff": kickoff_time.isoformat(),
            "league": {
                "id": league_id,
                "tier": league_profile.tier,
                "elo_offset": league_offset,
                "home_league_id": home_lg,
                "away_league_id": away_lg,
                "home_league_offset": home_lg_prof.elo_offset,
                "away_league_offset": away_lg_prof.elo_offset,
            },
            "form": {
                "home": {
                    "15d": home_form.form_15d,
                    "30d": home_form.form_30d,
                    "60d": home_form.form_60d,
                    "90d": home_form.form_90d,
                    "residual_mean": home_form.residual_mean,
                    "residual_variance": home_form.residual_variance,
                    "net_goal_difference": home_form.net_goal_difference,
                    "matches_count": home_form.matches_evaluated,
                },
                "away": {
                    "15d": away_form.form_15d,
                    "30d": away_form.form_30d,
                    "60d": away_form.form_60d,
                    "90d": away_form.form_90d,
                    "residual_mean": away_form.residual_mean,
                    "residual_variance": away_form.residual_variance,
                    "net_goal_difference": away_form.net_goal_difference,
                    "matches_count": away_form.matches_evaluated,
                },
            },
            "player_impact": {
                "home": {
                    "certainty": home_lineup_impact.lineup_certainty_score if home_lineup_impact else 0.65,
                    "attack_delta": att_delta_h,
                    "defense_delta": def_delta_h,
                    "absent_count": home_lineup_impact.absent_starter_count if home_lineup_impact else 0,
                },
                "away": {
                    "certainty": away_lineup_impact.lineup_certainty_score if away_lineup_impact else 0.65,
                    "attack_delta": att_delta_a,
                    "defense_delta": def_delta_a,
                    "absent_count": away_lineup_impact.absent_starter_count if away_lineup_impact else 0,
                },
            },
            "tactics": {
                "home_lambda_delta": tactical_report.net_home_intensity_delta,
                "away_lambda_delta": tactical_report.net_away_intensity_delta,
                "home_press_vs_buildup": tactical_report.home_pressing_vs_away_buildup,
                "away_press_vs_buildup": tactical_report.away_pressing_vs_home_buildup,
                "high_line_danger_home": tactical_report.high_line_vs_counter_exposure_home,
                "high_line_danger_away": tactical_report.high_line_vs_counter_exposure_away,
                "set_piece_home": tactical_report.set_piece_differential_home,
                "set_piece_away": tactical_report.set_piece_differential_away,
                "qualitative_narratives": tactical_report.qualitative_narratives,
            },
            "missing_indicators": {
                "home_history_missing": len(valid_home_hist) == 0,
                "away_history_missing": len(valid_away_hist) == 0,
                "lineups_unconfirmed": lineup_status != LineupStatus.CONFIRMED,
                "tactics_defaulted": home_tactics is None or away_tactics is None,
            },
        }

        return FeatureSnapshotRecord(
            id=s_uuid,
            fixture_id=f_uuid,
            observed_at=now,
            effective_from=eff_from,
            data_cutoff_at=data_cutoff_at,
            home_elo=round(adj_home_elo, 2),
            away_elo=round(adj_away_elo, 2),
            home_attack=adj_home_attack,
            home_defense=adj_home_defense,
            away_attack=adj_away_attack,
            away_defense=adj_away_defense,
            home_rest_days=home_rest_days,
            away_rest_days=away_rest_days,
            lineup_status=resolved_lineup_status,
            data_coverage_score=coverage_score,
            features_payload=payload,
            created_at=now,
        )

    def _calculate_rest_days(
        self,
        valid_history: List[MatchHistoryEntry],
        kickoff_time: datetime,
        data_cutoff_at: datetime,
    ) -> int:
        """Calculates days of rest since prior match before data_cutoff_at."""
        if not valid_history:
            return 7  # Standard default assumption if unobserved

        k_utc = kickoff_time if kickoff_time.tzinfo else kickoff_time.replace(tzinfo=timezone.utc)
        latest_match = max(
            valid_history,
            key=lambda m: m.match_date if m.match_date.tzinfo else m.match_date.replace(tzinfo=timezone.utc),
        )
        latest_date = (
            latest_match.match_date
            if latest_match.match_date.tzinfo
            else latest_match.match_date.replace(tzinfo=timezone.utc)
        )
        days = round((k_utc - latest_date).total_seconds() / 86400.0)
        return max(1, min(45, days))

    def _resolve_overall_lineup_status(
        self,
        home_impact: Optional[TeamLineupImpact],
        away_impact: Optional[TeamLineupImpact],
    ) -> LineupStatus:
        if not home_impact or not away_impact:
            return LineupStatus.PREDICTED

        if home_impact.status == LineupStatus.CONFIRMED and away_impact.status == LineupStatus.CONFIRMED:
            return LineupStatus.CONFIRMED
        if home_impact.status in (LineupStatus.PROBABLE, LineupStatus.CONFIRMED) and away_impact.status in (
            LineupStatus.PROBABLE,
            LineupStatus.CONFIRMED,
        ):
            return LineupStatus.PROBABLE
        return LineupStatus.PREDICTED

    def _compute_coverage_score(
        self,
        has_home_history: bool,
        has_away_history: bool,
        has_lineups: bool,
        has_tactics: bool,
        lineup_status: LineupStatus,
    ) -> float:
        """Calculates data coverage score [0.0, 1.0]."""
        score = 0.0
        if has_home_history:
            score += 0.30
        if has_away_history:
            score += 0.30
        if has_tactics:
            score += 0.15

        if lineup_status == LineupStatus.CONFIRMED:
            score += 0.25
        elif lineup_status == LineupStatus.PROBABLE:
            score += 0.18
        elif has_lineups:
            score += 0.12
        else:
            score += 0.05

        return round(min(1.0, max(0.0, score)), 2)
