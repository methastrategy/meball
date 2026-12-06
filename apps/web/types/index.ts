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

export interface MatchEvent {
  id: string;
  minute: number;
  extra_minute?: number | null;
  team: "home" | "away";
  event_type: "GOAL" | "PENALTY_GOAL" | "OWN_GOAL" | "PENALTY_MISSED" | "YELLOW_CARD" | "SECOND_YELLOW" | "RED_CARD" | "SUBSTITUTION" | "VAR_DECISION";
  player_name: string;
  assist_player_name?: string | null;
  sub_in_player_name?: string | null;
  detail?: string | null;
  var_reversed?: boolean;
}

export interface InPlayMatchStatistics {
  possession_home: number;
  possession_away: number;
  shots_home: number;
  shots_away: number;
  shots_on_target_home: number;
  shots_on_target_away: number;
  expected_goals_home: number;
  expected_goals_away: number;
  big_chances_home: number;
  big_chances_away: number;
  corners_home: number;
  corners_away: number;
  fouls_home: number;
  fouls_away: number;
  yellow_cards_home: number;
  yellow_cards_away: number;
  red_cards_home: number;
  red_cards_away: number;
  goalkeeper_saves_home: number;
  goalkeeper_saves_away: number;
  passes_home: number;
  passes_away: number;
  pass_accuracy_home: number;
  pass_accuracy_away: number;
}

export interface PlayerPitchPosition {
  id: string;
  name: string;
  number: number;
  position: string;
  grid_x: number;
  grid_y: number;
  rating?: number | null;
  is_captain?: boolean;
  goals?: number;
  yellow_cards?: number;
  red_cards?: number;
}

export interface TeamLineupPitch {
  formation: string;
  coach?: string | null;
  starters: PlayerPitchPosition[];
  substitutes: PlayerPitchPosition[];
  missing_players?: Array<{ name: string; reason: string }>;
}

export interface MatchLineupsResponse {
  fixture_id: string;
  home: TeamLineupPitch;
  away: TeamLineupPitch;
}

export interface AttackMomentumPoint {
  minute: number;
  value: number;
}

export interface LiveStandingsRow {
  rank: number;
  team_id: string;
  team_name: string;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_diff: number;
  points: number;
  live_rank_delta: number;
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

export interface MatchCenterResponse {
  fixture_id: string;
  status: "SCHEDULED" | "LIVE" | "HALFTIME" | "FINISHED" | "POSTPONED";
  minute?: number | null;
  stoppage_minute: number;
  period?: string | null;
  score: {
    home: number;
    away: number;
    halftime_home?: number | null;
    halftime_away?: number | null;
  };
  aggregate_score?: { home: number; away: number } | null;
  penalty_score?: { home: number; away: number } | null;
  events: MatchEvent[];
  statistics: InPlayMatchStatistics;
  lineups: MatchLineupsResponse;
  momentum: AttackMomentumPoint[];
  live_standings: LiveStandingsRow[];
}

export interface ResearchPage {
  title: string;
  description: string;
}
