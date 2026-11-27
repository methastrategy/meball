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
