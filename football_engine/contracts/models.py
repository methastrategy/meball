"""Data contracts and domain models for meBall quantitative platform."""

from __future__ import annotations
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, model_validator


class FixtureStatus(str, Enum):
    SCHEDULED = "SCHEDULED"
    LIVE = "LIVE"
    HALFTIME = "HALFTIME"
    FINISHED = "FINISHED"
    POSTPONED = "POSTPONED"
    CANCELLED = "CANCELLED"
    ABANDONED = "ABANDONED"


class LineupStatus(str, Enum):
    PREDICTED = "PREDICTED"
    PROBABLE = "PROBABLE"
    CONFIRMED = "CONFIRMED"
    UNAVAILABLE = "UNAVAILABLE"
    UNKNOWN = "UNKNOWN"


class OddsFormat(str, Enum):
    DECIMAL = "decimal"
    HONG_KONG = "hong_kong"
    MALAY = "malay"
    INDONESIAN = "indonesian"


class League(BaseModel):
    id: str
    name: str
    country: str
    season: int
    tier: int = 1


class Team(BaseModel):
    id: str
    name: str
    short_name: str
    country: str
    founded_year: Optional[int] = None
    venue_name: Optional[str] = None
    logo_url: Optional[str] = None


class FixtureResult(BaseModel):
    home_goals: int = Field(ge=0)
    away_goals: int = Field(ge=0)
    half_time_home: Optional[int] = Field(default=None, ge=0)
    half_time_away: Optional[int] = Field(default=None, ge=0)
    home_xg: Optional[float] = Field(default=None, ge=0.0)
    away_xg: Optional[float] = Field(default=None, ge=0.0)


class Fixture(BaseModel):
    id: str
    league: League
    home_team: Team
    away_team: Team
    kickoff_time: datetime
    status: FixtureStatus = FixtureStatus.SCHEDULED
    venue: Optional[str] = None
    result: Optional[FixtureResult] = None
    live_minute: Optional[int] = None
    current_home_goals: Optional[int] = None
    current_away_goals: Optional[int] = None


class Probabilities1X2(BaseModel):
    home_win: float = Field(ge=0.0, le=1.0)
    draw: float = Field(ge=0.0, le=1.0)
    away_win: float = Field(ge=0.0, le=1.0)

    @model_validator(mode="after")
    def check_sum_normalized(self) -> Probabilities1X2:
        total = self.home_win + self.draw + self.away_win
        if abs(total - 1.0) > 1e-4:
            raise ValueError(f"1X2 probabilities must sum to 1.0 ± 1e-4, got {total}")
        return self


class ExpectedGoals(BaseModel):
    home: float = Field(ge=0.0)
    away: float = Field(ge=0.0)
    goal_difference: float = Field(default=0.0)


class ScoreProbability(BaseModel):
    score: str
    home_goals: int = Field(ge=0)
    away_goals: int = Field(ge=0)
    probability: float = Field(ge=0.0, le=1.0)


class DerivativeMarkets(BaseModel):
    over_1_5: float = Field(ge=0.0, le=1.0)
    under_1_5: float = Field(ge=0.0, le=1.0)
    over_2_5: float = Field(ge=0.0, le=1.0)
    under_2_5: float = Field(ge=0.0, le=1.0)
    over_3_5: float = Field(ge=0.0, le=1.0)
    under_3_5: float = Field(ge=0.0, le=1.0)
    btts_yes: float = Field(ge=0.0, le=1.0)
    btts_no: float = Field(ge=0.0, le=1.0)
    home_clean_sheet: float = Field(ge=0.0, le=1.0)
    away_clean_sheet: float = Field(ge=0.0, le=1.0)


class QualityMetrics(BaseModel):
    data_coverage_score: float = Field(ge=0.0, le=1.0)
    lineup_status: LineupStatus = LineupStatus.PREDICTED
    calibration_status: str = "CALIBRATED"
    uncertainty_index: float = Field(ge=0.0, le=1.0)


class PredictionResult(BaseModel):
    fixture_id: str
    prediction_type: str = "FOOTBALL_ONLY"
    model_version: str
    predicted_at: datetime
    data_cutoff_at: datetime
    probabilities: Optional[Probabilities1X2] = None
    expected_goals: Optional[ExpectedGoals] = None
    top_scores: List[ScoreProbability] = Field(default_factory=list)
    derivative_markets: Optional[DerivativeMarkets] = None
    quality: QualityMetrics
    warnings: List[str] = Field(default_factory=list)
    is_abstain: bool = False
    abstain_reason: Optional[str] = None

    @model_validator(mode="after")
    def validate_prediction_state(self) -> PredictionResult:
        if self.data_cutoff_at > self.predicted_at:
            raise ValueError("data_cutoff_at cannot be later than predicted_at")
        if not self.is_abstain:
            if self.probabilities is None:
                raise ValueError("Active prediction must have probabilities")
            if self.expected_goals is None:
                raise ValueError("Active prediction must have expected_goals")
            if self.derivative_markets is None:
                raise ValueError("Active prediction must have derivative_markets")
        return self


class MarketDeVigResult(BaseModel):
    overround: float
    margin_percent: float
    implied_raw: Dict[str, float]
    devigged_probabilities: Dict[str, float]
    shin_z_factor: Optional[float] = None


# --- SofaScore-Grade Match Centre Contracts ---

class MatchEventType(str, Enum):
    GOAL = "GOAL"
    PENALTY_GOAL = "PENALTY_GOAL"
    OWN_GOAL = "OWN_GOAL"
    PENALTY_MISSED = "PENALTY_MISSED"
    YELLOW_CARD = "YELLOW_CARD"
    SECOND_YELLOW = "SECOND_YELLOW"
    RED_CARD = "RED_CARD"
    SUBSTITUTION = "SUBSTITUTION"
    VAR_DECISION = "VAR_DECISION"


class MatchEvent(BaseModel):
    id: str
    minute: int = Field(ge=0)
    extra_minute: Optional[int] = Field(default=None, ge=0)
    team: str  # "home" or "away"
    event_type: MatchEventType
    player_name: str
    assist_player_name: Optional[str] = None
    sub_in_player_name: Optional[str] = None
    detail: Optional[str] = None
    var_reversed: bool = False


class InPlayMatchStatistics(BaseModel):
    possession_home: int = Field(ge=0, le=100)
    possession_away: int = Field(ge=0, le=100)
    shots_home: int = Field(default=0, ge=0)
    shots_away: int = Field(default=0, ge=0)
    shots_on_target_home: int = Field(default=0, ge=0)
    shots_on_target_away: int = Field(default=0, ge=0)
    expected_goals_home: float = Field(default=0.0, ge=0.0)
    expected_goals_away: float = Field(default=0.0, ge=0.0)
    big_chances_home: int = Field(default=0, ge=0)
    big_chances_away: int = Field(default=0, ge=0)
    corners_home: int = Field(default=0, ge=0)
    corners_away: int = Field(default=0, ge=0)
    fouls_home: int = Field(default=0, ge=0)
    fouls_away: int = Field(default=0, ge=0)
    yellow_cards_home: int = Field(default=0, ge=0)
    yellow_cards_away: int = Field(default=0, ge=0)
    red_cards_home: int = Field(default=0, ge=0)
    red_cards_away: int = Field(default=0, ge=0)
    goalkeeper_saves_home: int = Field(default=0, ge=0)
    goalkeeper_saves_away: int = Field(default=0, ge=0)
    passes_home: int = Field(default=0, ge=0)
    passes_away: int = Field(default=0, ge=0)
    pass_accuracy_home: float = Field(default=0.0, ge=0.0, le=100.0)
    pass_accuracy_away: float = Field(default=0.0, ge=0.0, le=100.0)

    @model_validator(mode="after")
    def validate_possession(self) -> InPlayMatchStatistics:
        if self.possession_home + self.possession_away != 100:
            raise ValueError(f"Possession must sum to 100% (got {self.possession_home} + {self.possession_away})")
        return self


class PlayerPitchPosition(BaseModel):
    id: str
    name: str
    number: int
    position: str  # GK, DF, MF, FW, etc.
    grid_x: float = Field(ge=0.0, le=100.0)  # Horizontal pitch %
    grid_y: float = Field(ge=0.0, le=100.0)  # Vertical pitch %
    rating: Optional[float] = Field(default=None, ge=1.0, le=10.0)
    is_captain: bool = False
    goals: int = 0
    yellow_cards: int = 0
    red_cards: int = 0


class TeamLineupPitch(BaseModel):
    formation: str  # e.g. "4-3-3", "4-2-3-1"
    coach: Optional[str] = None
    starters: List[PlayerPitchPosition]
    substitutes: List[PlayerPitchPosition] = Field(default_factory=list)
    missing_players: List[Dict[str, Any]] = Field(default_factory=list)


class MatchLineupsResponse(BaseModel):
    fixture_id: str
    home: TeamLineupPitch
    away: TeamLineupPitch


class AttackMomentumPoint(BaseModel):
    minute: int = Field(ge=0, le=130)
    value: float = Field(ge=-100.0, le=100.0)  # >0: Home attack pressure, <0: Away attack pressure


class LiveStandingsRow(BaseModel):
    rank: int
    team_id: str
    team_name: str
    played: int
    won: int
    draw: int
    lost: int
    goals_for: int
    goals_against: int
    goal_diff: int
    points: int
    live_rank_delta: int = 0  # +1, -1, 0 rank movement based on current live score


class MatchScoreState(BaseModel):
    home: int = Field(ge=0)
    away: int = Field(ge=0)
    halftime_home: Optional[int] = Field(default=None, ge=0)
    halftime_away: Optional[int] = Field(default=None, ge=0)


class MatchCenterResponse(BaseModel):
    fixture_id: str
    status: FixtureStatus
    minute: Optional[int] = None
    stoppage_minute: int = 0
    period: Optional[str] = None  # 1H, HT, 2H, ET, PEN, FT
    score: MatchScoreState
    aggregate_score: Optional[Dict[str, int]] = None
    penalty_score: Optional[Dict[str, int]] = None
    events: List[MatchEvent] = Field(default_factory=list)
    statistics: InPlayMatchStatistics
    lineups: MatchLineupsResponse
    momentum: List[AttackMomentumPoint] = Field(default_factory=list)
    live_standings: List[LiveStandingsRow] = Field(default_factory=list)
