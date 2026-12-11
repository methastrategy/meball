"""Pydantic v2 data contracts for meBall 2.0 local-first quant research."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, model_validator

IssuanceMode = Literal["ISSUED", "HISTORICAL_REPLAY"]
Disposition = Literal["AVAILABLE", "ABSTAIN", "DATA_BLOCKED", "INVALID"]
CalibrationStatus = Literal["UNVALIDATED_RESEARCH", "CALIBRATED"]
LineOrigin = Literal["SYNTHETIC_PROXY", "MANUAL_INPUT", "OBSERVED_MARKET", "DEMO"]
CompetitionCode = Literal["EPL", "SERIE_A", "BUNDESLIGA", "UCL", "UEL"]
FixtureStatus = Literal["SCHEDULED", "POSTPONED", "FINISHED", "CANCELLED"]


class SourceManifest(BaseModel):
    source_id: str
    dataset_version: str
    license_name: str
    license_approved: bool = True
    competitions: List[str] = Field(default_factory=list)
    seasons: List[str] = Field(default_factory=list)
    source_hash: str
    ingested_at: datetime
    record_count: int = 0
    quarantined_count: int = 0
    blocked_reason: Optional[str] = None


class CanonicalTeam(BaseModel):
    team_id: str
    canonical_name: str
    competition_code: CompetitionCode
    provider_id: str
    source_id: str
    aliases: List[str] = Field(default_factory=list)


class CanonicalFixture(BaseModel):
    fixture_id: str
    provider_fixture_id: str
    source_id: str
    competition_code: CompetitionCode
    season: str
    matchday: int
    home_team_id: str
    away_team_id: str
    home_team_name: str
    away_team_name: str
    is_neutral_venue: bool = False
    created_at: datetime

    @model_validator(mode="after")
    def validate_distinct_teams(self) -> "CanonicalFixture":
        if self.home_team_id == self.away_team_id:
            raise ValueError("home_team_id and away_team_id must be distinct")
        return self


class FixtureRevision(BaseModel):
    revision_id: str
    fixture_id: str
    kickoff_utc: datetime
    status: FixtureStatus
    venue: Optional[str] = None
    is_neutral_venue: bool = False
    observed_at: datetime
    effective_from: datetime
    revision_seq: int = Field(ge=1)
    reason: Optional[str] = None


class ResultRevision(BaseModel):
    revision_id: str
    fixture_id: str
    home_goals: int = Field(ge=0)
    away_goals: int = Field(ge=0)
    home_shots: Optional[int] = Field(default=None, ge=0)
    away_shots: Optional[int] = Field(default=None, ge=0)
    home_sot: Optional[int] = Field(default=None, ge=0)
    away_sot: Optional[int] = Field(default=None, ge=0)
    observed_at: datetime
    effective_from: datetime
    revision_seq: int = Field(ge=1)
    is_regulation_time: bool = True
    reason: Optional[str] = None


class PreMatchOddsSnapshot(BaseModel):
    fixture_id: str
    observed_at: Optional[datetime] = None
    effective_from: Optional[datetime] = None
    source_book: str = "Pinnacle"
    odds_home: Optional[float] = Field(default=None, gt=1.0)
    odds_draw: Optional[float] = Field(default=None, gt=1.0)
    odds_away: Optional[float] = Field(default=None, gt=1.0)
    ah_line: Optional[float] = None
    ah_home_odds: Optional[float] = Field(default=None, gt=1.0)
    ah_away_odds: Optional[float] = Field(default=None, gt=1.0)
    over_2_5_odds: Optional[float] = Field(default=None, gt=1.0)
    under_2_5_odds: Optional[float] = Field(default=None, gt=1.0)
    # Isolated closing odds strictly for post-hoc evaluation (never passed to forecast inputs)
    closing_home: Optional[float] = Field(default=None, gt=1.0)
    closing_draw: Optional[float] = Field(default=None, gt=1.0)
    closing_away: Optional[float] = Field(default=None, gt=1.0)

    def available_at(self, cutoff: datetime) -> bool:
        return all(
            instant is not None and instant.utcoffset() is not None and instant <= cutoff
            for instant in (self.observed_at, self.effective_from)
        )


class QuarantineRecord(BaseModel):
    quarantine_id: str
    source_id: str
    raw_identifier: str
    entity_kind: Literal["fixture", "team", "result", "manifest"]
    reason_code: str
    detail: str
    observed_at: datetime


class AHISettlementRow(BaseModel):
    line: float = Field(ge=-2.0, le=2.0)
    line_origin: LineOrigin = "SYNTHETIC_PROXY"
    p_full_win: float = Field(ge=0.0, le=1.0)
    p_half_win: float = Field(ge=0.0, le=1.0)
    p_push: float = Field(ge=0.0, le=1.0)
    p_half_loss: float = Field(ge=0.0, le=1.0)
    p_full_loss: float = Field(ge=0.0, le=1.0)
    p_void: float = Field(default=0.0, ge=0.0, le=1.0)
    expected_return: float
    win_prob: float = Field(ge=0.0, le=1.0)
    lose_prob: float = Field(ge=0.0, le=1.0)
    fair_decimal_odds: Optional[float] = Field(default=None, gt=1.0)
    market_decimal_odds: Optional[float] = Field(default=None, gt=1.0)
    value_edge_pct: Optional[float] = None

    @model_validator(mode="after")
    def validate_settlement_sum(self) -> "AHISettlementRow":
        total = (
            self.p_full_win
            + self.p_half_win
            + self.p_push
            + self.p_half_loss
            + self.p_full_loss
            + self.p_void
        )
        if abs(total - 1.0) > 1e-6:
            raise ValueError(f"AHI settlement probabilities must sum to 1.0, got {total}")
        return self


class ScoreDistributionPayload(BaseModel):
    max_goals: int = 8
    matrix: List[List[float]]
    prob_home: float = Field(ge=0.0, le=1.0)
    prob_draw: float = Field(ge=0.0, le=1.0)
    prob_away: float = Field(ge=0.0, le=1.0)
    prob_over_1_5: float = Field(default=0.0, ge=0.0, le=1.0)
    prob_under_1_5: float = Field(default=1.0, ge=0.0, le=1.0)
    prob_over_2_5: float = Field(ge=0.0, le=1.0)
    prob_under_2_5: float = Field(ge=0.0, le=1.0)
    prob_over_3_5: float = Field(default=0.0, ge=0.0, le=1.0)
    prob_under_3_5: float = Field(default=1.0, ge=0.0, le=1.0)
    prob_btts_yes: float = Field(ge=0.0, le=1.0)
    prob_btts_no: float = Field(ge=0.0, le=1.0)
    prob_dc_1x: float = Field(default=0.0, ge=0.0, le=1.0)
    prob_dc_x2: float = Field(default=0.0, ge=0.0, le=1.0)
    prob_dc_12: float = Field(default=0.0, ge=0.0, le=1.0)
    expected_goal_diff: float
    tail_mass_truncated: float = Field(ge=0.0, le=1.0)
    fair_ahi_line: Optional[float] = None
    ahi_table: List[AHISettlementRow] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_coherence(self) -> "ScoreDistributionPayload":
        mat_sum = sum(sum(row) for row in self.matrix)
        if abs(mat_sum - 1.0) > 1e-6:
            raise ValueError(f"Score matrix sum must be 1.0 ± 1e-6, got {mat_sum}")
        sum_1x2 = self.prob_home + self.prob_draw + self.prob_away
        if abs(sum_1x2 - 1.0) > 1e-6:
            raise ValueError(f"1X2 probabilities must sum to 1.0 ± 1e-6, got {sum_1x2}")
        return self


class ForecastRecord(BaseModel):
    forecast_id: str
    fixture_id: str
    dataset_version: str
    model_id: str = "D02"
    issuance_mode: IssuanceMode
    disposition: Disposition
    calibration_status: CalibrationStatus = "UNVALIDATED_RESEARCH"
    data_cutoff_at: datetime
    observed_at: datetime
    effective_from: datetime
    input_manifest_hash: str
    home_elo: Optional[float] = None
    away_elo: Optional[float] = None
    lambda_home: Optional[float] = None
    lambda_away: Optional[float] = None
    home_history_count: int = 0
    away_history_count: int = 0
    coverage: float = Field(default=0.0, ge=0.0, le=1.0)
    confidence_tier: str = "BELOW_THRESHOLD"
    recommended_pick: Optional[str] = None
    market_anchor_used: bool = False
    reason_codes: List[str] = Field(default_factory=list)
    probabilities: Optional[ScoreDistributionPayload] = None

    @model_validator(mode="after")
    def validate_disposition_exclusivity(self) -> "ForecastRecord":
        if self.disposition == "AVAILABLE" and self.probabilities is None:
            raise ValueError("AVAILABLE forecast must include probabilities")
        if self.disposition != "AVAILABLE" and self.probabilities is not None:
            raise ValueError(f"Forecast with disposition={self.disposition} must have probabilities=None")
        return self


class MetricWithCI(BaseModel):
    value: float
    ci_lower: float
    ci_upper: float


class MarketMetricSummary(BaseModel):
    market: str
    n_resolved: int
    log_loss: MetricWithCI
    brier_score: MetricWithCI
    rps: Optional[MetricWithCI] = None
    ece: float


class ModelComparisonRow(BaseModel):
    model_id: str
    model_label: str
    markets: List[MarketMetricSummary]


class ExperimentDenominator(BaseModel):
    requested: int
    eligible: int
    forecasted: int
    abstained: int
    resolved: int
    exclusions: Dict[str, int] = Field(default_factory=dict)


class ConfidenceTierMetrics(BaseModel):
    market: str
    threshold: float
    n_selected: int
    coverage_pct: float
    hit_rate_pct: float
    ci_lower: float
    ci_upper: float
    avg_fair_odds: Optional[float] = None
    realized_roi_pct: Optional[float] = None
    ece: Optional[float] = None


class ExperimentRunSummary(BaseModel):
    experiment_id: str
    dataset_version: str
    created_at: datetime
    issuance_mode: IssuanceMode = "HISTORICAL_REPLAY"
    split_policy: str = "same_day_group_walk_forward"
    input_manifest_hash: str
    denominator: ExperimentDenominator
    models: List[ModelComparisonRow]
    confidence_tiers: Dict[str, List[ConfidenceTierMetrics]] = Field(default_factory=dict)
    calibration_info: Optional[Dict[str, Any]] = None
    notes: List[str] = Field(default_factory=list)


class ReleaseFileEntry(BaseModel):
    path: str
    sha256: str
    size_bytes: int


class ReleaseManifest(BaseModel):
    release_id: str
    schema_version: str = "2.0.0"
    dataset_version: str
    experiment_id: Optional[str] = None
    created_at: datetime
    issuance_mode: IssuanceMode = "HISTORICAL_REPLAY"
    calibration_status: CalibrationStatus = "UNVALIDATED_RESEARCH"
    season_policy_lock: str = "2025/26_DENIED"
    files: List[ReleaseFileEntry] = Field(default_factory=list)
