# meBall v3.1 — Production Polish & Operations Plan

- **Status:** Approved & Executing
- **Baseline Commit:** `96aaf4e` (`feat(quant): add OOS parameter sweep, paper-trading shadow ledger, and resilience test suite`)
- **Empirical Evidence:** [`docs/EXPERIMENT_REPORT.md`](./EXPERIMENT_REPORT.md) (`fd-uk-v2`, `3,064` OOS fixtures with pre-match odds)
- **Target Production URL:** `https://meball.vercel.app/`

---

## Empirical Baseline & Motivation

From the out-of-sample parameter sweep in `docs/EXPERIMENT_REPORT.md`:

| Metric / Strategy | Previous (`0.40 / 0.60`) | Sweep-Optimal (`0.15 / 0.85`) | Delta |
| :--- | :---: | :---: | :---: |
| **OOS Log Loss** | `0.97029` | **`0.96627`** | `-0.00402` (better) |
| **OOS Brier Score** | `0.57751` | **`0.57491`** | `-0.00260` (better) |
| **OOS RPS** | `0.19485` | **`0.19377`** | `-0.00108` (better) |
| **High Hit-Rate (`P >= 0.70`)** | `79.0%` hit (`-0.54%` flat, `+12.80%` 0.25x Kelly) | **`78.7%` hit (`-0.46%` flat, `+41.00%` 0.25x Kelly)** | `+28.20%` Kelly ROI |
| **Value +EV (`EV >= 2% \| Edge >= 1% \| P >= 0.35`)** | Legacy (`EV >= 3% \| Edge >= 2%`) | **`+19.67%` flat 1u ROI, `+9.87%` 0.25x Kelly, `50.0%` hit (`n=46`)** | Positive OOS ROI |

---

## Phase A — Optimal Blend (`0.15 / 0.85`), Updated `+EV` Gate & Dual Strategy Badges

1. **Quant Engine (`apps/web/lib/live/verdict.ts`)**
   - Update S02 log-linear blend weights to `BLEND_W_MODEL = 0.15` / `BLEND_W_MARKET = 0.85`.
   - Update `valueEdge.isPositiveEv` gate to:
     `evPct >= 2.0 && edgePct >= 1.0 && best.model >= 0.35`.
   - Add `pickTag: "HIGH_HIT" | "VALUE_EV" | "BOTH" | null` to `MatchVerdict`:
     - `HIGH_HIT`: straight 1X2 probability `>= 0.70` OR Double Chance (`1X`/`X2`) probability `>= 0.78`.
     - `VALUE_EV`: `valueEdge?.isPositiveEv === true`.
     - `BOTH`: meets both `HIGH_HIT` and `VALUE_EV`.
2. **Dual Strategy Badges (`MatchRow.tsx`, `MatchInspectorPanel.tsx`)**
   - Render Emerald **High Hit-Rate** badge (`HIGH HIT` / `เน้นชัวร์`) for `HIGH_HIT` or `BOTH`.
   - Render Amber **+EV Value** badge (`+EV`) for `VALUE_EV` or `BOTH`.
   - Surface strategy badges clearly in both the match row and the Inspector Quant tab without hiding standalone `+EV` fixtures behind `Skip`.
3. **Cross-Language Parity (`tests/test_quant_parity.py`, `tests/fixtures/quant_parity.jsonl`)**
   - Synchronize Python reference blend (`0.15 / 0.85`), `+EV` gate (`EV >= 2.0%`, `Edge >= 1.0%`, `P >= 0.35`), and `pickTag` assertions against TypeScript `computeSilentVerdict`.

---

## Phase B — Paper-Trading Shadow Ledger UI & Sync Automation

1. **Shadow Ledger Component (`apps/web/components/live/ShadowLedgerCard.tsx`)**
   - Fetches `GET /api/v1/live/ledger` on mount and provides a 1-click **Sync & Reconcile** action (`POST /api/v1/live/ledger`).
   - Implements all 5 required surface states: `Loading`, `Error`, `Empty`, `Stale`, and `Insufficient Data / Abstain` (`settled < 5`).
   - Displays Captured / Pending / Settled counts, 1X2 Hit Rate, Flat 1u ROI, `+EV` ROI, Avg Brier, Avg Log Loss, and recent ledger entries.
2. **Picks Page Integration (`apps/web/components/live/PicksSummaryApp.tsx`)**
   - Mount `<ShadowLedgerCard />` inside `/picks`.
   - Display Dual Strategy Badges (`HIGH_HIT` / `+EV`) on pick rows.
3. **Automation Script (`scripts/sync-ledger.ps1`)**
   - PowerShell operational script calling `POST /api/v1/live/ledger` against local or production (`https://meball.vercel.app`) endpoints with structured stdout summary and non-zero exit on error.

---

## Phase C — Rolling Dynamic Elo & Historical Data Fetch Hardening

1. **Rolling Dynamic Elo Overlay (`apps/web/lib/live/rollingElo.ts`)**
   - Layers chronological post-match Dynamic Elo updates (matching `football_engine/models/elo.py`: `home_advantage = 65`, `k_factor = 24`, non-linear GD multiplier) from settled `.cache/live/schedule-*.json` files over bundled `teams/index.json` base Elos.
   - Wired into `apps/web/lib/live/verdict.ts` only when explicit `homeElo`/`awayElo` are NOT supplied (preserving deterministic unit & cross-language parity tests).
2. **Historical CSV Fetch Resilience (`football_engine/research/football_data_uk.py`)**
   - Add polite `User-Agent` and `Accept` headers.
   - Add 2-attempt exponential backoff retry on transient `httpx.HTTPError` / `429` / `5xx` responses.

---

## Phase D — Docker Web Stack, Deployment Guide & Vercel Readiness

1. **Containerization (`infrastructure/docker/Dockerfile.web`, `docker-compose.yml`)**
   - Multi-stage Node 20 Alpine Dockerfile for `@meball/web` with conditional `NEXT_STANDALONE=1` support.
   - Add `web` service to `docker-compose.yml` with persistent volumes (`web_cache`, `web_data`) and healthcheck against `/api/v1/live/ledger`.
2. **Vercel Serverless Compatibility (`apps/web/lib/live/cache.ts`, `apps/web/lib/live/ledger.ts`)**
   - Gracefully fall back to `os.tmpdir()/meball` when running on Vercel (`VERCEL=1`) where `/var/task` is read-only, preserving live `Sync & Reconcile` and warm-lambda caching.
3. **Deployment Documentation (`docs/DEPLOY.md`)**
   - Document Local Dev, Docker Compose, Vercel Production, Scheduled Ledger Sync, and Healthcheck verification.

---

## Verification Gates

All gates must pass before committing and pushing to `origin/main`:
1. `python -m pytest tests/ -q`
2. `npm --prefix apps/web run typecheck`
3. `npm --prefix apps/web run lint`
4. `npm --prefix apps/web run build`
5. `npm --prefix apps/web run test` (Playwright E2E + unit/API specs)
6. `node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint` on all modified/new UI components
7. Post-push live smoke check on `https://meball.vercel.app/`, `/picks`, and `/api/v1/live/ledger`.
