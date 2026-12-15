# meBall v6 — Autonomous Quant Edge & Live Tracking Plan for Codex CLI

- **Repository Root:** `D:\METHA\meRepos\Websites\meball`
- **Target Branch:** `main` (commit & push to `origin/main` after all checks pass)
- **Shell Environment:** Windows PowerShell 5.1 (`;` for command sequencing, check `$LASTEXITCODE`; never use `&&` or `||`)
- **Diagnostic Origin (`/analyze` + `/merea`):**
  1. `apps/web/vercel.json` currently runs `/api/cron/sync-ledger` only once per day (`0 4 * * *` = 11:00 BKK), so pre-kickoff closing odds are missed before evening matches kick off and `clv_1x2_pct` / `clv_hdp_pct` stay empty.
  2. `LedgerAnalyticsCard.tsx` and `ledger.ts` currently compute Equity Curve and ROI only for `1X2` (`flatPnl1x2`), omitting Asian Handicap 5-outcome PnL (`flatPnlHdp`) and HDP Equity Curve.
  3. Two high-signal features — **Rest Days Differential** (`rest_days_home - rest_days_away`) and **Market Steam** (`opening -> closing` price movement) — have not yet been empirically tested across our `17,617` historical fixtures or surfaced in `MatchInspectorPanel.tsx`.

---

## 0. Mandatory Invariants (`AGENTS.md`)

1. **Empirical Gate (Zero Unverified Heuristics):** Never inject a Rest Days or Market Steam adjustment into `verdict.ts` unless the walk-forward backtest proves **strictly better OOS Log Loss AND strictly better AH Flat ROI** over the baseline. If a signal does not beat baseline, surface it strictly as a read-only diagnostic badge in `MatchInspectorPanel.tsx`.
2. **Mathematical Coherence & Parity:**
   - Keep `probs1x2` simplex sum $= 1.0 \pm 10^{-5}$ and `scoreMatrix6x6` sum $= 1.0 \pm 10^{-5}$.
   - `tests/test_quant_parity.py` MUST remain `100%` passing (when `restDaysDiff` / `steamPct` are omitted/null, `computeSilentVerdict` must produce bit-identical output).
3. **UI / Design Craft (`medesign`):**
   - Preserve **Direction A: Precision Swiss Quant Slate** and dual Dark/Light mode via CSS variables (`globals.css`).
   - Typography: `"Inter", "IBM Plex Sans Thai", ...` (`letter-spacing: 0`, `line-height >= 1.72` for Thai).
   - Every interactive `<button>` MUST have `>= 44×44px` hit area (`.touch-target`), `:focus-visible` ring, and explicit `[&:hover]:` + `[&:active]:` classes (`medesign lint` = `0` hard errors).
   - Never use Tailwind v3 opacity modifiers on CSS custom properties (e.g. `bg-[var(--bg-elevated)]/60`).
   - Keep ESLint warnings at **`0`**.

---

## 1. Workstream A — Hourly Free GitHub Actions Cron & Pre-Kickoff Closing-Odds Capture (Real Live CLV)

### A1. Hourly GitHub Actions Cron Workflow
- **New File:** `.github/workflows/sync-ledger.yml`
- **Behavior:**
  - Trigger on `schedule: - cron: "15 * * * *"` (hourly at `:15`) and `workflow_dispatch`.
  - Check if `secrets.CRON_SECRET` is configured; if missing, exit `0` cleanly with a clear log notice (`CRON_SECRET not configured; skipping`) so forks/unconfigured runs don't spam failed workflow emails.
  - When `CRON_SECRET` is present, call `curl -fsS -H "Authorization: Bearer $CRON_SECRET" "https://meball.vercel.app/api/cron/sync-ledger"` and print the JSON summary (`ok`, `captured`, `settled`, `closingRefreshed`, `supabaseSynced`).

### A2. Pre-Kickoff Closing-Odds Refresh (`refreshClosingOddsForPendingAsync`)
- **Files:** `apps/web/lib/live/ledger.ts`, `apps/web/app/api/cron/sync-ledger/route.ts`, `apps/web/app/api/v1/live/ledger/route.ts`
- **Behavior:**
  - Keep `capturedOdds` on `verdict1x2` and `verdictHandicap` **strictly immutable** after initial capture.
  - Add `refreshClosingOddsForPendingAsync(schedule)` (and sync helper `refreshClosingOddsForPending(schedule)`):
    - For any `PENDING` ledger entry whose matching fixture in `schedule.matches` is still `UPCOMING` (`Date.now() < Date.parse(m.kickoffUtc)`):
      - Extract current live `1X2` / `HDP` odds (`oddsFor1x2` / `oddsForHdp`).
      - Update `closingOdds1x2`, `closingOddsHdp`, `clv1x2Pct`, `clvHdpPct`, and `steam1x2Pct` / `steamHdpPct` (`((1/closing - 1/captured) * 100)` implied probability movement) in the ledger entry and sync updated rows to Supabase.
      - Only overwrite `closingOdds*` while `UPCOMING` (strictly before kickoff, never after kickoff).
  - Call `refreshClosingOddsForPendingAsync` inside `/api/cron/sync-ledger` and `POST /api/v1/live/ledger` across `offsets = [-2, -1, 0, 1]`.

---

## 2. Workstream B — Asian Handicap PnL (`flatPnlHdp`) & Dual `1X2` / `HDP` Equity Curve on `/picks`

### B1. Additive Supabase Migration
- **New File:** `supabase/migrations/003_meball_v6_hdp_pnl.sql`
  ```sql
  ALTER TABLE public.paper_ledger
    ADD COLUMN IF NOT EXISTS flat_pnl_hdp DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS steam_1x2_pct DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS steam_hdp_pct DOUBLE PRECISION;
  ```

### B2. Exact 5-Outcome HDP PnL & Summary Aggregation
- **Files:** `apps/web/lib/live/ledger.ts`, `apps/web/lib/live/supabaseStore.ts`
- **Changes:**
  - Add optional `flatPnlHdp?: number | null`, `steam1x2Pct?: number | null`, `steamHdpPct?: number | null` to `PaperLedgerEntry`.
  - In `reconcileLedgerWithSchedule` / `reconcileLedgerWithScheduleAsync`:
    - When `gradeHandicap` is settled (`FULL_WIN`, `HALF_WIN`, `PUSH`, `HALF_LOSS`, `FULL_LOSS`), compute `flatPnlHdp` using `entry.verdictHandicap.capturedOdds` (or fallback `1.90` only when `capturedOdds` is missing):
      - `FULL_WIN -> +(odds - 1.0)`
      - `HALF_WIN -> +0.5 * (odds - 1.0)`
      - `PUSH -> 0.0`
      - `HALF_LOSS -> -0.5`
      - `FULL_LOSS -> -1.0`
  - Extend `PaperLedgerSummary` with:
    - `flatRoiHdpPct: number | null`
    - `avgClvHdpPct: number | null`
    - `hdpEquityCurve: Array<{ dateBkk: string; cumulativePnl: number; settledCount: number }>`
    - `byLeague`: include `settledHdp`, `flatRoiHdpPct`, and `avgClvHdpPct` alongside existing `1X2` fields.
  - Map `flat_pnl_hdp`, `steam_1x2_pct`, `steam_hdp_pct` in `supabaseStore.ts` (and ensure `supabaseStore.ts` handles missing v6 columns gracefully if migration `003` hasn't been run yet in an older environment).

### B3. Dual `1X2` / `Handicap` Analytics Toggle in `LedgerAnalyticsCard.tsx`
- **File:** `apps/web/components/live/LedgerAnalyticsCard.tsx`
- **Changes:**
  - Add a clean segmented toggle (`1X2` | `Handicap (ต่อ/รอง)`) in the header of `LedgerAnalyticsCard`.
  - Switch the SVG cumulative Equity Curve, summary ROI/CLV pills, and Per-League breakdown table cleanly between `1X2` and `Handicap` metrics.
  - Preserve all 5 surface states (`Loading`, `Error`, `Empty`, `Stale`, `Insufficient Data / ABSTAIN`), TH/EN labels, `44×44px` `.touch-target`, and `[&:hover]:` + `[&:active]:` classes (`medesign lint` = `0` hard errors).

---

## 3. Workstream C — Empirical Walk-Forward Backtest for Rest Days & Market Steam + Inspector Diagnostics

### C1. Leak-Free Signal Backtest (`football_engine/research/v6_signal_backtest.py`)
- **New Files:** `football_engine/research/v6_signal_backtest.py`, `tests/test_v6_signal_backtest.py`
- **Behavior:**
  - Load all resolved historical CSVs in `data/raw/football_data_uk/raw_csv/*.csv` (`17,617` matches across 8 leagues), sorted strictly chronologically.
  - Track per-team `last_match_date` strictly before `match_date` to compute `rest_days_home`, `rest_days_away`, and `rest_diff = rest_days_home - rest_days_away` (clamped `2..14`, `fatigue_flag` when `< 4` days vs opponent `>= 6` days).
  - Compute Pinnacle `opening -> closing` AH steam: `steam_home_pct = ((1/pcahh) - (1/pahh)) * 100` (when `ahch == ah_line`, else line move `ahch - ah_line`).
  - Run walk-forward OOS sweep testing:
    - Baseline `M3_AH_ANCHORED` (`w_model = 0.25`)
    - Rest Days lambda penalty grid (`0%, 2%, 4%, 6%` when rest diff $\ge 3$ days)
    - Steam filter / alignment vs reverse-steam avoidance
  - Output `data/experiments/v6_signal_report.json` and `docs/V6_SIGNAL_EXPERIMENT_REPORT.md` with exact OOS Log Loss, Brier, 5-outcome counts, Non-Loss %, Flat ROI, and CLV %.

### C2. Apply Empirical Gate & Surface Diagnostic Badges in `MatchInspectorPanel.tsx`
- **Files:** `apps/web/lib/live/verdict.ts`, `apps/web/lib/live/schedule.ts`, `apps/web/components/live/MatchInspectorPanel.tsx`
- **Changes:**
  - **Empirical Gate:** Only apply a Rest Days / Steam adjustment inside `verdict.ts` if `docs/V6_SIGNAL_EXPERIMENT_REPORT.md` proves **both** lower OOS Log Loss AND higher AH Flat ROI than baseline; otherwise leave `verdict.ts` scoring untouched and document the empirical outcome in `docs/V6_SIGNAL_EXPERIMENT_REPORT.md`.
  - **Diagnostic Badges in `MatchInspectorPanel.tsx`:**
    - Compute recent rest days when historical schedule context is available (or display `restDays` / `steamPct` when present in `quant` / `ledger`), rendering clean, non-intrusive diagnostic pills inside `MatchInspectorPanel.tsx` (e.g. `พัก H/A`, `ราคาไหล +X%`) without inventing missing numbers (show only when empirically available).

---

## 4. Verification Checklist & Ship Protocol

Run these exact commands in `D:\METHA\meRepos\Websites\meball` (PowerShell 5.1) after completing all edits:

1. **Run `v6_signal_backtest` & Full Python Test Suite:**
   ```powershell
   python -m football_engine.research.v6_signal_backtest; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   python -m pytest tests/ -q; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   ```
   Must exit `0` with all tests passing (including `tests/test_quant_parity.py` and `tests/test_v6_signal_backtest.py`).

2. **Web Typecheck, Lint (0 warnings) & Production Build:**
   ```powershell
   npm --prefix apps/web run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   npm --prefix apps/web run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   npm --prefix apps/web run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
   ```

3. **Design Audit (`medesign lint`):**
   ```powershell
   node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint apps/web/components/live/LedgerAnalyticsCard.tsx
   node C:\Users\hotme\.gemini\config\skills\medesign-skill\bin\medesign.js lint apps/web/components/live/MatchInspectorPanel.tsx
   ```
   Both must exit `0` with `0` hard failures.

4. **Playwright E2E Suite (Add tests for `refreshClosingOddsForPending`, `flatPnlHdp` 5-outcome math, and `LedgerAnalyticsCard` `1X2`/`HDP` toggle):**
   ```powershell
   if (Test-Path apps\web\.next) { Move-Item -Path apps\web\.next -Destination "apps\web\.next.bak.$(Get-Date -Format 'yyyyMMddHHmmss')" -Force }
   npm --prefix apps/web run test -- --workers=1
   ```
   All Playwright tests must pass.

5. **Commit & Push to `origin/main`:**
   ```powershell
   git status -s
   git add -A
   git commit -m "feat(v6): add hourly GH Cron for live CLV, HDP equity curve, and Rest/Steam empirical backtest"
   git push origin main
   ```
