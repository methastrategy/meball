# meBall — REST & Realtime API Specification

Base Path: `/api/v1`

## 1. System & Health Endpoints

### `GET /api/v1/health`
Checks backend services, memory, and database connectivity.
- **Response `200 OK`**:
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "environment": "development",
  "timestamp": "2026-11-27T15:20:00Z",
  "services": {
    "database": "connected",
    "redis": "connected",
    "prediction_engine": "ready"
  }
}
```

## 2. Fixtures & Live Matches

### `GET /api/v1/fixtures`
Query Parameters:
- `date`: `YYYY-MM-DD` (optional, default: today)
- `league_id`: string (optional)
- `status`: `SCHEDULED`, `LIVE`, `FINISHED`, `POSTPONED` (optional)

- **Response `200 OK`**:
```json
{
  "date": "2026-11-27",
  "total": 1,
  "fixtures": [
    {
      "id": "e4b9-40b5-9c5a",
      "league": {
        "id": "PL",
        "name": "Premier League",
        "country": "England",
        "season": 2026
      },
      "kickoff_time": "2026-11-27T20:00:00Z",
      "status": "SCHEDULED",
      "home_team": {
        "id": "ARS",
        "name": "Arsenal",
        "short_name": "ARS",
        "logo_url": null
      },
      "away_team": {
        "id": "CHE",
        "name": "Chelsea",
        "short_name": "CHE",
        "logo_url": null
      },
      "venue": "Emirates Stadium, London"
    }
  ]
}
```

### `GET /api/v1/fixtures/{fixture_id}`
Returns match metadata, confirmed or predicted lineups, match statistics, and timeline events.

## 3. Quantitative Predictions

### `GET /api/v1/predictions/{fixture_id}`
Returns math-derived, point-in-time prediction snapshot.

- **Response `200 OK`**:
```json
{
  "fixture_id": "e4b9-40b5-9c5a",
  "prediction_type": "FOOTBALL_ONLY",
  "model_version": "v1.1-dc-poisson",
  "predicted_at": "2026-11-27T18:00:00Z",
  "data_cutoff_at": "2026-11-27T18:00:00Z",
  "probabilities": {
    "home_win": 0.5234,
    "draw": 0.2541,
    "away_win": 0.2225
  },
  "expected_goals": {
    "home": 1.78,
    "away": 1.05
  },
  "top_scores": [
    {"score": "1-0", "probability": 0.1245},
    {"score": "2-1", "probability": 0.1082},
    {"score": "2-0", "probability": 0.1054},
    {"score": "1-1", "probability": 0.0987},
    {"score": "3-1", "probability": 0.0625}
  ],
  "derivative_markets": {
    "over_2_5": 0.5621,
    "under_2_5": 0.4379,
    "btts_yes": 0.5482,
    "btts_no": 0.4518,
    "home_clean_sheet": 0.3499,
    "away_clean_sheet": 0.1686
  },
  "quality": {
    "data_coverage_score": 0.92,
    "lineup_status": "PREDICTED",
    "calibration_status": "CALIBRATED",
    "uncertainty_index": 0.14
  },
  "warnings": [
    "Away starting goalkeeper missing due to ankle injury"
  ],
  "is_abstain": false
}
```

## 4. Market & Odds De-vigging

### `POST /api/v1/market/devig`
Request:
```json
{
  "odds_format": "decimal",
  "home_odds": 1.85,
  "draw_odds": 3.75,
  "away_odds": 4.50,
  "method": "shin"
}
```
Response:
```json
{
  "overround": 1.0295,
  "margin_percent": 2.95,
  "implied_raw": {"home": 0.5405, "draw": 0.2667, "away": 0.2222},
  "devigged_probabilities": {"home": 0.5250, "draw": 0.2590, "away": 0.2160},
  "shin_z_factor": 0.0182
}
```

## 5. SofaScore-Grade Match Centre Endpoints

### `GET /api/v1/fixtures/{id}/match-center`
Consolidated endpoint delivering everything needed for a rich live match center: live score, clock, timeline events, in-play comparative statistics, 2D pitch lineups with ratings, attack momentum, and live standings.

- **Response `200 OK`**:
```json
{
  "fixture_id": "fix-ucl-001",
  "status": "LIVE",
  "minute": 67,
  "stoppage_minute": 0,
  "period": "2H",
  "score": {"home": 2, "away": 1, "halftime_home": 1, "halftime_away": 0},
  "aggregate_score": {"home": 3, "away": 2},
  "penalty_score": null,
  "events": [
    {
      "id": "evt-1",
      "minute": 23,
      "extra_minute": null,
      "team": "home",
      "event_type": "GOAL",
      "player_name": "Bukayo Saka",
      "assist_player_name": "Martin Odegaard",
      "detail": "Normal Goal",
      "var_reversed": false
    },
    {
      "id": "evt-2",
      "minute": 54,
      "extra_minute": null,
      "team": "away",
      "event_type": "GOAL",
      "player_name": "Cole Palmer",
      "assist_player_name": "Enzo Fernandez",
      "detail": "Penalty Goal",
      "var_reversed": false
    },
    {
      "id": "evt-3",
      "minute": 62,
      "extra_minute": null,
      "team": "home",
      "event_type": "GOAL",
      "player_name": "Kai Havertz",
      "assist_player_name": "Declan Rice",
      "detail": "Header",
      "var_reversed": false
    }
  ],
  "statistics": {
    "possession_home": 58,
    "possession_away": 42,
    "shots_home": 14,
    "shots_away": 8,
    "shots_on_target_home": 6,
    "shots_on_target_away": 3,
    "expected_goals_home": 1.84,
    "expected_goals_away": 0.95,
    "big_chances_home": 3,
    "big_chances_away": 1,
    "corners_home": 7,
    "corners_away": 3,
    "fouls_home": 8,
    "fouls_away": 11,
    "yellow_cards_home": 1,
    "yellow_cards_away": 2,
    "red_cards_home": 0,
    "red_cards_away": 0,
    "goalkeeper_saves_home": 2,
    "goalkeeper_saves_away": 4,
    "passes_home": 482,
    "passes_away": 349,
    "pass_accuracy_home": 87.5,
    "pass_accuracy_away": 81.2
  },
  "lineups": {
    "formation_home": "4-3-3",
    "formation_away": "4-2-3-1",
    "coach_home": "Mikel Arteta",
    "coach_away": "Enzo Maresca",
    "starters_home": [
      {"id": "p-1", "name": "David Raya", "number": 22, "position": "GK", "grid_x": 50, "grid_y": 10, "rating": 7.1, "is_captain": false},
      {"id": "p-2", "name": "Bukayo Saka", "number": 7, "position": "RW", "grid_x": 85, "grid_y": 75, "rating": 8.4, "is_captain": false}
    ],
    "starters_away": [
      {"id": "p-11", "name": "Robert Sanchez", "number": 1, "position": "GK", "grid_x": 50, "grid_y": 90, "rating": 6.3, "is_captain": false}
    ]
  },
  "momentum": [
    {"minute": 15, "value": 45.0},
    {"minute": 30, "value": 68.0},
    {"minute": 45, "value": 15.0},
    {"minute": 60, "value": -35.0},
    {"minute": 67, "value": 52.0}
  ],
  "live_standings": [
    {"rank": 1, "team_id": "ARS", "team_name": "Arsenal", "played": 12, "won": 9, "draw": 2, "lost": 1, "goals_for": 28, "goals_against": 10, "goal_diff": 18, "points": 29, "live_rank_delta": 0},
    {"rank": 2, "team_id": "MCI", "team_name": "Manchester City", "played": 12, "won": 8, "draw": 3, "lost": 1, "goals_for": 26, "goals_against": 11, "goal_diff": 15, "points": 27, "live_rank_delta": 0}
  ]
}
```

### `GET /api/v1/fixtures/{id}/events`
Chronological event stream for match event timeline.

### `GET /api/v1/fixtures/{id}/statistics`
In-play comparative statistical metrics across attacking, passing, defending, and disciplinary areas.

### `GET /api/v1/fixtures/{id}/lineups`
Detailed 2D pitch lineups, player ratings, substitutes bench, coach names, and injured/suspended lists.

### `GET /api/v1/fixtures/{id}/momentum`
Minute-by-minute attack momentum flow ($M(t) \in [-100, 100]$).
