export interface League {
  id: string;
  name: string;
  country: string;
  season: number;
  tier: number;
}

export interface Team {
  id: string;
  name: string;
  short_name: string;
  country: string;
  venue_name?: string;
  logo_url?: string;
}

export interface Fixture {
  id: string;
  league: League;
  home_team: Team;
  away_team: Team;
  kickoff_time: string;
  status: "SCHEDULED" | "LIVE" | "HALFTIME" | "FINISHED" | "POSTPONED";
  venue?: string;
  live_minute?: number;
  current_home_goals?: number;
  current_away_goals?: number;
}

export interface Probabilities1X2 {
  home_win: number;
  draw: number;
  away_win: number;
}

export interface ScoreProbability {
  score: string;
  home_goals: number;
  away_goals: number;
  probability: number;
}

export interface DerivativeMarkets {
  over_1_5: number;
  under_1_5: number;
  over_2_5: number;
  under_2_5: number;
  over_3_5: number;
  under_3_5: number;
  btts_yes: number;
  btts_no: number;
  home_clean_sheet: number;
  away_clean_sheet: number;
}

export interface QualityMetrics {
  data_coverage_score: number;
  lineup_status: "PREDICTED" | "PROBABLE" | "CONFIRMED" | "UNAVAILABLE" | "UNKNOWN";
  calibration_status: string;
  uncertainty_index: number;
}

export interface PredictionResult {
  fixture_id: string;
  prediction_type: string;
  model_version: string;
  predicted_at: string;
  data_cutoff_at: string;
  probabilities?: Probabilities1X2;
  expected_goals?: {
    home: number;
    away: number;
    goal_difference?: number;
  };
  top_scores: ScoreProbability[];
  derivative_markets?: DerivativeMarkets;
  quality: QualityMetrics;
  warnings: string[];
  is_abstain: boolean;
  abstain_reason?: string;
}
