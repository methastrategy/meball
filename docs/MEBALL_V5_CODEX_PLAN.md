# meBall v5 — Autonomous Execution Plan for Codex CLI

- **Repository Root:** `D:\METHA\meRepos\Websites\meball`
- **Target Branch:** `main` (commit & push to `origin/main` after all checks pass)
- **Shell Environment:** Windows PowerShell 5.1 (`;` for command sequencing, check `$LASTEXITCODE`; never use `&&` or `||`)
- **Scope:** Production hardening (Cron `+1d`, Supabase `desc` ordering, zero-warning `next/font`), 11-league historical training expansion + Closing Line Value (CLV) tracking, and `/picks` Equity Curve + Per-League analytics UI (no Telegram bot).

---

## 0. Mandatory Invariants (`AGENTS.md`)

1. **Temporal Integrity & Zero Fabrication:** Never fabricate match data, probabilities, odds, or ROI metrics. Backtesting and live predictions must strictly preserve point-in-time cutoffs.
2. **Mathematical Coherence:**
   - Keep `probs1x2` simplex sum $= 1.0 \pm 10^{-5}$ and `scoreMatrix6x6` sum $= 1.0 \pm 10^{-5}$.
   - `tests/test_quant_parity.py` MUST continue to pass without altering its assertions.
3. **UI / Design Craft (`medesign`):**
   - Preserve **Direction A: Precision Swiss Quant Slate** and dual Dark/Light mode via CSS variables (`globals.css`).
   - Typography: `"Inter", "IBM Plex Sans Thai", ...` (`letter-spacing: 0`, `line-height >= 1.72` for Thai).
   - Every interactive `<button>` MUST have `>= 44×44px` hit area (`.touch-target`), `:focus-visible` ring, and explicit `[&:hover]:` + `[&:active]:` classes (`medesign lint` = `0` hard failures).
   - Never use Tailwind v3 opacity modifiers on CSS custom properties (e.g. `bg-[var(--bg-elevated)]/60`); use solid CSS vars or `opacity-[0.92]`.
   - Every new analytics card must handle `Loading`, `Error`, `Empty`, `Stale`, and `Insufficient Data / ABSTAIN` (`settled < 5`) states.

---

## 1. Workstream A — Production Hardening (Cron `+1d`, Supabase Ordering, Zero-Warning `next/font`)

### A1. Capture `+1d` After-Midnight BKK Matches in Vercel Cron
- **File:** `apps/web/app/api/cron/sync-ledger/route.ts`
- **Changes:**
  - Update `const offsets = [-2, -1, 0];` to `const offsets = [-2, -1, 0, 1];` so late-night BKK (`00:00–05:00`) European fixtures are captured pre-kickoff by Cron.
  - Capture upcoming picks for `offsets[i] >= 0` (`0` and `+1`) and accumulate `totalCaptured` and `totalSkipped`.
  - Collect all `UPCOMING` matches across `offsets[i] >= 0` (`0` and `+1`) into `upcomingPool` before calling `buildDailyHandicapSteps(upcomingPool, todayBkk)` and `captureDailyStepsAsync(dailySteps)` (matching `apps/web/lib/live/picks.ts`).

### A2. Fix Supabase 2,000-Row Pagination Ordering
- **File:** `apps/web/lib/live/supabaseStore.ts`
- **Changes:**
  - In `fetchSupabaseLedgerEntries`, query `order=captured_at.desc&limit=2000` instead of `order=captured_at.asc&limit=2000`, then `.reverse()` the mapped array before returning so once `paper_ledger` exceeds `2,000` rows, the newest `2,000` entries are always retained.

### A3. Eliminate `@next/next/no-page-custom-font` Lint Warning via `next/font/google`
- **Files:** `apps/web/app/layout.tsx`, `apps/web/app/globals.css`
- **Changes:**
  - In `layout.tsx`, import `Inter`, `Space_Grotesk`, `IBM_Plex_Sans_Thai`, and `JetBrains_Mono` from `next/font/google` with `variable` options (`--font-inter`, `--font-space-grotesk`, `--font-ibm-thai`, `--font-jetbrains`), remove the manual Google Fonts `<link>` tags in `<head>`, and apply the `.variable` class names to `<html ...>`.
  - In `globals.css`, update `--font-display`, `--font-body`, and `--font-mono` to reference those CSS variables with the existing system fallbacks.
  - **Acceptance Check:** `npm --prefix apps/web run lint` exits `0` with **0 warnings**.
  - *(Note: If offline/restricted build environments fail to download Google Fonts during `next build`, verify `next build` succeeds cleanly in this workspace; if `next/font/google` throws a build error offline, keep `next/font/google` only if `next build` passes with `exit 0`.)*

---

## 2. Workstream B — 11-League Historical Training Coverage + Closing Line Value (CLV)

### B1. Expand Historical Adapter for `E1`, `N1`, `P1`
- **Files:** `football_engine/research/contracts.py`, `football_engine/research/football_data_uk.py`
- **Changes:**
  - Add `"CHAMPIONSHIP"`, `"EREDIVISIE"`, `"PRIMEIRA_LIGA"` to `CompetitionCode` in `contracts.py` (if typed as `Literal[...]`).
  - Add `"E1": "CHAMPIONSHIP"`, `"N1": "EREDIVISIE"`, `"P1": "PRIMEIRA_LIGA"` to `FD_UK_LEAGUES` in `football_data_uk.py` (alongside `E0`, `I1`, `D1`, `SP1`, `F1`).
  - Attempt polite download of missing CSVs (`SP1`, `F1`, `E1`, `N1`, `P1`) into `data/raw/football_data_uk/raw_csv/`. If `football-data.co.uk` resets TLS (`WinError 10054`), fall back gracefully to existing local CSVs without failing tests. If new CSVs are downloaded, re-run the release publisher so `apps/web/data/releases/.../teams/index.json` includes Elo, attack/defense, and `home_gd_ema` / `away_gd_ema` / `sot_diff_ema` for the newly added teams.

### B2. Closing Line Value (CLV) Persistence & Reconciliation
- **New Migration:** `supabase/migrations/002_meball_v5_clv.sql`
  ```sql
  ALTER TABLE public.paper_ledger
    ADD COLUMN IF NOT EXISTS closing_odds_1x2 DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS closing_odds_hdp DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS clv_1x2_pct DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS clv_hdp_pct DOUBLE PRECISION;
  ```
- **Files:** `apps/web/lib/live/ledger.ts`, `apps/web/lib/live/supabaseStore.ts`
- **Changes:**
  - Add optional `closingOdds1x2?: number | null`, `closingOddsHdp?: number | null`, `clv1x2Pct?: number | null`, `clvHdpPct?: number | null` to `PaperLedgerEntry` and `avgClv1x2Pct: number | null` to `PaperLedgerSummary`.
  - During `reconcileLedgerWithSchedule` / `reconcileLedgerWithScheduleAsync`: when a match transitions to `SETTLED`, extract available closing `1X2` / `HDP` odds from `live.verdict.quant` (e.g., `marketDevig1x2` or `valueEdge.decimalOdds` / `handicapQuant.odds`) and compute `clvPct = Number((((capturedOdds / closingOdds) - 1.0) * 100.0).toFixed(2))` when both captured and closing odds are valid (`> 1.0`).
  - Sync these 4 columns cleanly in `supabaseStore.ts` (`toSupabaseRow` / `fromSupabaseRow`). Note: guard gracefully in `supabaseStore.ts` if the live Supabase table doesn't yet have the `002` columns (or document clearly if migration `002` needs to be run).

---

## 3. Workstream C — Equity Curve Chart & Per-League Breakdown UI on `/picks`

### C1. Aggregate Equity Curve & Per-League Metrics in `ledger.ts`
- **File:** `apps/web/lib/live/ledger.ts`
- **Changes:**
  - Extend `PaperLedgerSummary` with:
    - `equityCurve: Array<{ dateBkk: string; cumulativePnl: number; settledCount: number }>` (chronological cumulative sum of `flatPnl1x2` grouped by `dateBkk` across `SETTLED` entries).
    - `byLeague: Array<{ leagueCode: string; settled: number; wins1x2: number; losses1x2: number; winRatePct: number | null; flatRoiPct: number | null; avgClv1x2Pct: number | null }>`.

### C2. Create `LedgerAnalyticsCard.tsx` & Wire into `PicksSummaryApp.tsx`
- **New File:** `apps/web/components/live/LedgerAnalyticsCard.tsx`
- **Modified File:** `apps/web/components/live/PicksSummaryApp.tsx`
- **Requirements:**
  - Fetches or consumes `PaperLedgerSummary` (`equityCurve`, `byLeague`, `avgClv1x2Pct`) — pass via `ShadowLedgerCard` callback or a shared fetch in `PicksSummaryApp` / `LedgerAnalyticsCard` (`GET /api/v1/live/ledger`) so there are zero duplicate fetches if unified, or clean standalone state.
  - **Equity Curve SVG:** Pure lightweight inline `<svg>` polyline + area fill (zero new npm packages), dashed `0.00u` baseline, emerald stroke/fill when cumulative PnL $\ge 0$, crimson when $< 0$, tabular-nums min/max/current PnL labels.
  - **Per-League Table:** Responsive table showing `League | Settled | Win % | Flat ROI | Avg CLV` sorted by settled count descending.
  - **Surface States:** Explicitly render `Loading`, `Error` (with retry button), `Empty`, `Stale`, and `ABSTAIN / Preliminary` banner when `settled < 5`.
  - **Bilingual TH/EN** via `useAppPreferences()`.

---

## 4. Verification Checklist & Ship Protocol

Run these exact commands in `D:\METHA\meRepos\Websites\meball` (PowerShell 5.1) after completing all edits:

1. **Python Test Suite:**
   ```powershell
   python -m pytest tests/ -q
   ```
   Must exit `0` with all tests passing (including `tests/test_quant_parity.py` and `tests/test_ah_backtest.py`).

2. **Web Typecheck, Lint (0 warnings) & Production Build:**
   ```powershell
   npm --prefix apps/web run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   npm --prefix apps/web run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   npm --prefix apps/web run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   ```

3. **Design Audit (`medesign lint`):**
   ```powershell
   node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint apps/web/components/live/LedgerAnalyticsCard.tsx
   node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint apps/web/components/live/PicksSummaryApp.tsx
   ```
   Both must exit `0` with `0` hard failures.

4. **Playwright E2E Suite (Add tests for Cron `+1d`, Supabase `desc` ordering, CLV math, and `LedgerAnalyticsCard`):**
   ```powershell
   Remove-Item -Path apps\web\.next -Recurse -Force -ErrorAction SilentlyContinue
   npm --prefix apps/web run test -- --workers=1
   ```
   All Playwright tests must pass.

5. **Commit & Push to `origin/main`:**
   ```powershell
   git status -s
   git add -A
   git commit -m "feat(v5): harden cron/supabase, add CLV tracking, next/font, and /picks equity analytics"
   git push origin main
   ```
