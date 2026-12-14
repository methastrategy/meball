# meBall v4 — Cloud Persistence, 11-League Expansion & Step Track Record

- **Status:** Approved & Executing
- **Baseline Commit:** `eb053b0` (`feat(web): extract Pinnacle spreadHomeOdds and spreadAwayOdds from The Odds API`)
- **Empirical Reference:** [`docs/AH_EXPERIMENT_REPORT.md`](./AH_EXPERIMENT_REPORT.md) (`M2_DC_FORM_SOT` vs `M1_DC_ELO`, Step 3/4/5 simulation)
- **Target Production URL:** `https://meball.vercel.app/`

---

## Phase 1 — Supabase Postgres Persistence + Vercel Cron

1. **Database Schema (`supabase/migrations/001_meball_v4_ledger.sql`)**
   - `paper_ledger`: Immutable pre-kickoff pick snapshots + post-match settlement (`match_id`, `date_bkk`, `league_code`, `verdict_1x2`, `verdict_handicap`, `probs_1x2`, `market_devig_1x2`, `value_edge`, `status`, `grade_1x2`, `grade_handicap`, `flat_pnl_1x2`, `positive_ev_pnl`, `brier_1x2`, `log_loss_1x2`).
   - `odds_cache`: Shared 5-hour TTL cache for The Odds API responses (`cache_key`, `league_code`, `payload`, `fetched_at`, `expires_at`).
   - `step_ledger`: Daily Step 3/4/5 Handicap ticket snapshots & leg/ticket settlement (`step_key`, `date_bkk`, `tier`, `status`, `combined_multiplier`, `joint_survival_prob_pct`, `legs`, `ticket_status`, `ticket_pnl`).
2. **Supabase REST Client (`apps/web/lib/live/supabaseStore.ts`)**
   - Lightweight `fetch`-based PostgREST client using `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.
   - Graceful fallback to local JSONL / in-memory store when Supabase env vars are unset (preserving offline/test/local dev).
3. **Ledger Integration (`apps/web/lib/live/ledger.ts`, `apps/web/app/api/v1/live/ledger/route.ts`)**
   - Sync-through to Supabase on capture/reconcile and read-through with local fallback on `GET`/`POST /api/v1/live/ledger`.
4. **Automated Daily Sync (`apps/web/app/api/cron/sync-ledger/route.ts`, `apps/web/vercel.json`)**
   - `CRON_SECRET` Bearer-authenticated endpoint reconciling `[-2, -1, 0]` Bangkok dates for both Shadow Ledger and Step 3/4/5 Ledger.
   - `apps/web/vercel.json` schedules daily execution (`0 4 * * *` UTC / `11:00` Asia/Bangkok).

---

## Phase 2 — 11-League Expansion + 5-Hour Odds Quota Cache

1. **11-League Coverage (`apps/web/lib/live/schedule.ts`, `apps/web/lib/live/providers.ts`, `apps/web/lib/live/picks.ts`)**
   - Expand from 7 leagues (`EPL`, `LA_LIGA`, `SERIE_A`, `BUNDESLIGA`, `LIGUE_1`, `UCL`, `UEL`) to 11 leagues by adding:
     - `E1` — EFL Championship (`eng.2`, Football-Data.org `ELC`, API-Football `40`, Odds API `soccer_efl_champ`)
     - `N1` — Eredivisie (`ned.1`, Football-Data.org `DED`, API-Football `88`, Odds API `soccer_netherlands_eredivisie`)
     - `P1` — Primeira Liga (`por.1`, Football-Data.org `PPL`, API-Football `94`, Odds API `soccer_portugal_primeira_liga`)
     - `UECL` — UEFA Conference League (`uefa.europa.conf`, API-Football `848`, Odds API `soccer_uefa_europa_conference_league`)
2. **5-Hour Odds Quota Cache (`apps/web/lib/live/oddsCache.ts`)**
   - `TTL = 5h` (`5 * 60 * 60 * 1000 ms`) backed by Supabase `odds_cache` + in-memory fallback.
   - Queries The Odds API **only** for leagues that have `UPCOMING` matches on the requested Bangkok date, keeping monthly usage well under the 500 req/month free quota.

---

## Phase 3 — Venue-Split Form/SoT Quant Upgrade + Step 3/4/5 Track Record UI

1. **Venue-Split Form & SoT Export (`football_engine/research/publisher.py`)**
   - Compute chronological `home_gd_ema`, `away_gd_ema`, and `sot_diff_ema` (`alpha = 0.15`, `decay = 0.85`) from `ResearchStore` fixtures + results (`home_sot`, `away_sot`) and export into `teams/index.json` + `teams/{team_id}.json`.
2. **Quant Engine Upgrade (`apps/web/lib/live/verdict.ts`)**
   - Consume `homeGdEma`, `awayGdEma`, and `sotDiffEma` from bundled `teams/index.json` (or explicit `VerdictInput` fields) to apply the backtested `M2_DC_FORM_SOT` bounded residual scale:
     - `formAdj = 0.06 * (homeGdEma - awayGdEma) + 0.025 * (homeSotDiffEma - awaySotDiffEma)`
     - `formScale = exp(clamp(formAdj, -0.28, 0.28))`
     - `lamH *= formScale`, `lamA /= formScale`
   - Preserves `tests/test_quant_parity.py` determinism when explicit Elo/form overrides are omitted.
3. **Step 3/4/5 Historical Track Record (`apps/web/lib/live/stepLedger.ts`, `apps/web/components/live/HandicapStepCard.tsx`)**
   - Persist daily Step 3/4/5 tickets (with 5-color leg grades: `FULL_WIN`, `HALF_WIN`, `PUSH`, `HALF_LOSS`, `FULL_LOSS`, `PENDING`), compute ticket survival (`no FULL_LOSS` legs) and realized flat ROI, and render a **Track Record (Step 3 / 4 / 5)** section inside `HandicapStepCard` on `/picks`.

---

## Verification & Deploy Gates

1. `python -m pytest tests/ -q`
2. `npm --prefix apps/web run typecheck`
3. `npm --prefix apps/web run lint`
4. `npm --prefix apps/web run build`
5. `node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint` (`0` hard failures on modified/new UI components)
6. `npm --prefix apps/web run test` (clearing `apps/web/.next` before `playwright test` if `next build` was just run)
7. Push to `origin/main` and verify `https://meball.vercel.app/` and `https://meball.vercel.app/picks` return `HTTP 200`.
