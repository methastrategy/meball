-- meBall v4: Cloud Persistence for Paper-Trading Shadow Ledger, Odds Quota Cache, and Step 3/4/5 Track Record

CREATE TABLE IF NOT EXISTS public.paper_ledger (
  match_id TEXT PRIMARY KEY,
  date_bkk TEXT NOT NULL,
  league_code TEXT NOT NULL,
  home_name TEXT NOT NULL,
  away_name TEXT NOT NULL,
  kickoff_utc TIMESTAMPTZ NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL,
  data_source TEXT NOT NULL,
  verdict_1x2 JSONB NOT NULL,
  verdict_handicap JSONB NOT NULL,
  probs_1x2 JSONB,
  market_devig_1x2 JSONB,
  value_edge JSONB,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SETTLED')),
  settled_at TIMESTAMPTZ,
  final_home_score INTEGER,
  final_away_score INTEGER,
  grade_1x2 TEXT,
  grade_handicap TEXT,
  flat_pnl_1x2 DOUBLE PRECISION,
  positive_ev_pnl DOUBLE PRECISION,
  brier_1x2 DOUBLE PRECISION,
  log_loss_1x2 DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paper_ledger_date_bkk ON public.paper_ledger (date_bkk DESC);
CREATE INDEX IF NOT EXISTS idx_paper_ledger_status ON public.paper_ledger (status);

CREATE TABLE IF NOT EXISTS public.odds_cache (
  cache_key TEXT PRIMARY KEY,
  league_code TEXT NOT NULL,
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_odds_cache_expires_at ON public.odds_cache (expires_at);

CREATE TABLE IF NOT EXISTS public.step_ledger (
  step_key TEXT PRIMARY KEY,
  date_bkk TEXT NOT NULL,
  tier INTEGER NOT NULL CHECK (tier IN (3, 4, 5)),
  status TEXT NOT NULL CHECK (status IN ('READY', 'ABSTAIN')),
  combined_multiplier DOUBLE PRECISION,
  joint_survival_prob_pct DOUBLE PRECISION,
  legs JSONB NOT NULL,
  ticket_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (ticket_status IN ('PENDING', 'SETTLED', 'ABSTAIN')),
  settled_at TIMESTAMPTZ,
  ticket_pnl DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_step_ledger_date_bkk ON public.step_ledger (date_bkk DESC, tier);
