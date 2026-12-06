export type IssuanceMode = "ISSUED" | "HISTORICAL_REPLAY";
export type Disposition = "AVAILABLE" | "ABSTAIN" | "DATA_BLOCKED" | "INVALID";
export type CalibrationStatus = "UNVALIDATED_RESEARCH" | "CALIBRATED";
export type LineOrigin = "SYNTHETIC_PROXY" | "MANUAL_INPUT" | "DEMO";

export interface ActiveReleasePointer {
  release_id: string;
  schema_version: string;
  dataset_version: string;
  experiment_id: string | null;
  updated_at: string;
}

export interface ResearchMeta {
  release_id: string | null;
  schema_version: string | null;
  dataset_version: string | null;
  issuance_mode?: IssuanceMode;
  calibration_status?: CalibrationStatus;
  season_policy_lock?: string;
  updated_at?: string | null;
}

export interface ResearchEnvelope<T> {
  data: T | null;
  meta: ResearchMeta;
  error: {
    code: string;
    message: string;
  } | null;
}

export interface AHISettlementRow {
  line: number;
  line_origin: LineOrigin;
  p_full_win: number;
  p_half_win: number;
  p_push: number;
  p_half_loss: number;
  p_full_loss: number;
  p_void: number;
  expected_return: number;
  win_prob: number;
  lose_prob: number;
}

export interface ScoreDistributionPayload {
  max_goals: number;
  matrix: number[][];
  prob_home: number;
  prob_draw: number;
  prob_away: number;
  prob_over_2_5: number;
  prob_under_2_5: number;
  prob_btts_yes: number;
  prob_btts_no: number;
  expected_goal_diff: number;
  tail_mass_truncated: number;
  ahi_table: AHISettlementRow[];
}

export interface FixtureSummaryCard {
  fixture_id: string;
  competition_code: string;
  season: string;
  matchday: number;
  home_team_id: string;
  away_team_id: string;
  home_team_name: string;
  away_team_name: string;
  is_neutral_venue: boolean;
  venue: string | null;
  status: string;
  kickoff_utc: string;
  kickoff_bangkok: string;
  result: {
    home_goals: number;
    away_goals: number;
    observed_at: string;
    revision_seq: number;
  } | null;
  forecast: {
    forecast_id: string;
    model_id: string;
    issuance_mode: IssuanceMode;
    disposition: Disposition;
    calibration_status: CalibrationStatus;
    data_cutoff_at: string;
    reason_codes: string[];
    prob_home: number | null;
    prob_draw: number | null;
    prob_away: number | null;
    prob_over_2_5: number | null;
    prob_btts_yes: number | null;
  } | null;
}

export interface DateIndexEntry {
  date_bangkok: string;
  total: number;
  available: number;
  abstained: number;
  resolved: number;
}

export interface TodayPayload {
  selected_date: string | null;
  available_dates: DateIndexEntry[];
  fixtures: FixtureSummaryCard[];
}

export interface ForecastRecord {
  forecast_id: string;
  fixture_id: string;
  dataset_version: string;
  model_id: string;
  issuance_mode: IssuanceMode;
  disposition: Disposition;
  calibration_status: CalibrationStatus;
  data_cutoff_at: string;
  observed_at: string;
  effective_from: string;
  input_manifest_hash: string;
  home_elo: number | null;
  away_elo: number | null;
  lambda_home: number | null;
  lambda_away: number | null;
  home_history_count: number;
  away_history_count: number;
  coverage: number;
  reason_codes: string[];
  probabilities: ScoreDistributionPayload | null;
}

export interface FixtureDetailPayload {
  fixture: {
    fixture_id: string;
    provider_fixture_id: string;
    source_id: string;
    competition_code: string;
    season: string;
    matchday: number;
    home_team_id: string;
    away_team_id: string;
    home_team_name: string;
    away_team_name: string;
    is_neutral_venue: boolean;
    created_at: string;
  };
  latest_schedule: {
    revision_id: string;
    kickoff_utc: string;
    status: string;
    venue: string | null;
    is_neutral_venue: boolean;
    observed_at: string;
    revision_seq: number;
    reason: string | null;
  };
  kickoff_bangkok: string;
  latest_result: {
    revision_id: string;
    home_goals: number;
    away_goals: number;
    observed_at: string;
    revision_seq: number;
    reason: string | null;
  } | null;
  fixture_revisions: Array<{
    revision_id: string;
    kickoff_utc: string;
    status: string;
    observed_at: string;
    revision_seq: number;
    reason: string | null;
  }>;
  result_revisions: Array<{
    revision_id: string;
    home_goals: number;
    away_goals: number;
    observed_at: string;
    revision_seq: number;
    reason: string | null;
  }>;
  forecast: ForecastRecord | null;
}

export interface TeamDetailPayload {
  team: {
    team_id: string;
    canonical_name: string;
    competition_code: string;
    provider_id: string;
    source_id: string;
    aliases: string[];
  };
  current_elo: number | null;
  record: {
    played: number;
    wins: number;
    draws: number;
    losses: number;
    gf: number;
    ga: number;
  };
  fixtures: FixtureSummaryCard[];
}

export interface MetricWithCI {
  value: number;
  ci_lower: number;
  ci_upper: number;
}

export interface MarketMetricSummary {
  market: string;
  n_resolved: number;
  log_loss: MetricWithCI;
  brier_score: MetricWithCI;
  rps: MetricWithCI | null;
  ece: number;
}

export interface ExperimentRunSummary {
  experiment_id: string;
  dataset_version: string;
  created_at: string;
  issuance_mode: IssuanceMode;
  split_policy: string;
  input_manifest_hash: string;
  denominator: {
    requested: number;
    eligible: number;
    forecasted: number;
    abstained: number;
    resolved: number;
    exclusions: Record<string, number>;
  };
  models: Array<{
    model_id: string;
    model_label: string;
    markets: MarketMetricSummary[];
  }>;
  notes: string[];
}

export interface PerformanceSummaryPayload {
  dataset_version: string;
  issuance_mode: IssuanceMode;
  calibration_status: CalibrationStatus;
  calibration_bins_home_win: Array<{
    bin: string;
    count: number;
    avg_confidence: number | null;
    empirical_accuracy: number | null;
  }>;
  abstention_audit: {
    total_abstained: number;
    reason_counts: Record<string, number>;
    examples: Array<{
      fixture_id: string;
      match: string;
      competition_code: string;
      reason_codes: string[];
      home_history_count: number;
      away_history_count: number;
    }>;
  };
  resolved_ledger: Array<{
    fixture_id: string;
    match: string;
    competition_code: string;
    kickoff_utc: string;
    score: string;
    prob_home: number;
    prob_draw: number;
    prob_away: number;
  }>;
}

export interface DataSourcesPayload {
  dataset_version: string;
  release_id: string;
  season_policy_lock: string;
  allowed_competitions: string[];
  sources: Array<{
    source_id: string;
    dataset_version: string;
    license_name: string;
    license_approved: boolean;
    competitions: string[];
    seasons: string[];
    source_hash: string;
    ingested_at: string;
    record_count: number;
    quarantined_count: number;
    blocked_reason: string | null;
  }>;
  quarantine_count: number;
  quarantine_records: Array<{
    quarantine_id: string;
    source_id: string;
    raw_identifier: string;
    entity_kind: string;
    reason_code: string;
    detail: string;
    observed_at: string;
  }>;
}
