# meBall — Database Architecture & Schema Specification

## 1. Relational Principles & Constraints

- **Engine**: PostgreSQL 16+
- **Primary Keys**: UUIDv4 (`gen_random_uuid()`)
- **Audit Columns**: `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- **Temporal Provenance**: `event_time`, `effective_from`, `observed_at`, `data_cutoff_at`
- **Data Integrity Constraints**: Strict CHECK constraints for probability bounds $[0, 1]$, sum of 1X2 probabilities $\sum P = 1 \pm 10^{-5}$, and non-negative counts.

## 2. Core Relational Tables

### 2.1 Competitions & Teams
```sql
CREATE TABLE competitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(128) NOT NULL,
    country VARCHAR(64) NOT NULL,
    tier INT NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    canonical_name VARCHAR(128) NOT NULL,
    short_name VARCHAR(32) NOT NULL,
    country VARCHAR(64) NOT NULL,
    founded_year INT,
    venue_name VARCHAR(128),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE provider_entity_map (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_name VARCHAR(64) NOT NULL,
    entity_type VARCHAR(32) NOT NULL,
    provider_id VARCHAR(128) NOT NULL,
    canonical_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_provider_entity UNIQUE (provider_name, entity_type, provider_id)
);
```

### 2.2 Fixtures & Results
```sql
CREATE TYPE fixture_status AS ENUM (
    'SCHEDULED', 'TIMED', 'IN_PLAY', 'PAUSED', 'EXTRA_TIME',
    'PENALTY_SHOOTOUT', 'FINISHED', 'SUSPENDED', 'POSTPONED', 'CANCELLED', 'ABANDONED'
);

CREATE TABLE fixtures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competitions(id),
    season INT NOT NULL,
    matchday INT,
    kickoff_time TIMESTAMPTZ NOT NULL,
    status fixture_status NOT NULL DEFAULT 'SCHEDULED',
    home_team_id UUID NOT NULL REFERENCES teams(id),
    away_team_id UUID NOT NULL REFERENCES teams(id),
    venue_name VARCHAR(128),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_different_teams CHECK (home_team_id <> away_team_id)
);

CREATE TABLE fixture_results (
    fixture_id UUID PRIMARY KEY REFERENCES fixtures(id) ON DELETE CASCADE,
    full_time_home_goals INT NOT NULL CHECK (full_time_home_goals >= 0),
    full_time_away_goals INT NOT NULL CHECK (full_time_away_goals >= 0),
    half_time_home_goals INT CHECK (half_time_home_goals >= 0),
    half_time_away_goals INT CHECK (half_time_away_goals >= 0),
    home_xg NUMERIC(5, 2),
    away_xg NUMERIC(5, 2),
    settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 2.3 Feature Snapshots & Predictions
```sql
CREATE TABLE feature_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fixture_id UUID NOT NULL REFERENCES fixtures(id),
    snapshot_cutoff_at TIMESTAMPTZ NOT NULL,
    home_elo NUMERIC(8, 2) NOT NULL,
    away_elo NUMERIC(8, 2) NOT NULL,
    home_attack NUMERIC(6, 4) NOT NULL,
    home_defense NUMERIC(6, 4) NOT NULL,
    away_attack NUMERIC(6, 4) NOT NULL,
    away_defense NUMERIC(6, 4) NOT NULL,
    home_rest_days INT NOT NULL,
    away_rest_days INT NOT NULL,
    lineup_status VARCHAR(32) NOT NULL,
    features_payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fixture_id UUID NOT NULL REFERENCES fixtures(id),
    feature_snapshot_id UUID NOT NULL REFERENCES feature_snapshots(id),
    model_version VARCHAR(64) NOT NULL,
    prediction_type VARCHAR(32) NOT NULL DEFAULT 'FOOTBALL_ONLY',
    predicted_at TIMESTAMPTZ NOT NULL,
    data_cutoff_at TIMESTAMPTZ NOT NULL,
    home_win_prob DOUBLE PRECISION NOT NULL CHECK (home_win_prob BETWEEN 0 AND 1),
    draw_prob DOUBLE PRECISION NOT NULL CHECK (draw_prob BETWEEN 0 AND 1),
    away_win_prob DOUBLE PRECISION NOT NULL CHECK (away_win_prob BETWEEN 0 AND 1),
    expected_home_goals DOUBLE PRECISION NOT NULL CHECK (expected_home_goals >= 0),
    expected_away_goals DOUBLE PRECISION NOT NULL CHECK (expected_away_goals >= 0),
    score_matrix JSONB NOT NULL,
    data_quality_score DOUBLE PRECISION NOT NULL CHECK (data_quality_score BETWEEN 0 AND 1),
    is_abstain BOOLEAN NOT NULL DEFAULT FALSE,
    abstain_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_prob_sum CHECK (abs(home_win_prob + draw_prob + away_win_prob - 1.0) < 0.0001),
    CONSTRAINT chk_cutoff_valid CHECK (data_cutoff_at <= predicted_at)
);

CREATE INDEX idx_predictions_fixture_cutoff ON predictions(fixture_id, data_cutoff_at DESC);
CREATE INDEX idx_fixtures_kickoff ON fixtures(kickoff_time, status);
```
