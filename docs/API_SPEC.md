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
