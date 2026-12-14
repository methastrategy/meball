# meBall v3 — Master Blueprint & Phased Redesign Implementation Plan

> **Status:** Approved & In Execution
> **Benchmark Sources:** Host-verified live UX audit of `https://www.sofascore.com/` and `https://www.livescore.com/` (`1440×900`)
> **Target Aesthetic:** Direction A — *Precision Swiss Quant Slate* (`/medesign` Operate Mode)
> **Architecture Model:** 2-Pillar Consolidation (Next.js Unified App + Python Quant Research Engine)

---

## 1. Goal Description & Locked Decisions

Redesign and consolidate `meBall` from its 3-layer split-brain codebase into a cohesive, high-density **Hybrid Split-Pane Football Quant Workstation** that combines SofaScore's analytical density with LiveScore's visual calm—while fixing critical security/infra defects, eliminating `85%+` of redundant external API calls, and unifying quantitative parity between Python and TypeScript.

### Locked Design Decisions (from `/grill-me`)

| Axis | Locked Choice | Engineering Rationale |
| :--- | :--- | :--- |
| **Desktop Shell** | **Hybrid Split-Pane Workstation** (`~60%` left match feed / `~40%` sticky right Match Inspector) | Lets users scan high-density match rows and inspect Quant probabilities, `6×6` Score Matrix, Fair AHI, and live ESPN stats/events/lineups without losing feed scroll position. Collapses to bottom sheet / drawer on `< 1024px`. |
| **System Architecture** | **2 Core Pillars** (Next.js Unified App + Python Quant Research Engine) | Decouples the live web product from the stubbed v1 FastAPI `SandboxFootballProvider`. Keeps v1 FastAPI/Worker isolated and hardened as an optional backend module rather than blocking web delivery. |
| **Visual Identity** | **Direction A: Precision Swiss Quant Slate** | Obsidian charcoal dark (`#0B0D11` / `#12161D`) + Warm editorial paper light (`#F6F5F0` / `#FFFFFF`), Live Crimson (`#E11D48`), Quant Emerald (`#10B981`), Tactical Amber (`#F59E0B`), `Space Grotesk` + `Inter` + `IBM Plex Sans Thai` + `JetBrains Mono` (`tabular-nums`). Zero purple/neon AI slop. |
| **Live Data & Quota** | **฿0 Free-Tier Quota-Safe + Full Quant Inspector** | ESPN public scoreboard + summary endpoints (unlimited, free) for Live Scores, Events, Stats & Lineups; Football-Data.org & The Odds API protected by persistent file/memory cache for settled historical dates (`-4..-1`). |

---

## 2. User Review Required & Architectural Notes

- **Single Release Directory Consolidation:** `football_engine/research/publisher.py` currently publishes to `data/releases/`, while `apps/web/data/releases/` holds a duplicated copy. Phase 1 standardizes on a single canonical publish target (`apps/web/data/releases/`) so `verdict.ts` and `reader.ts` never read stale Elo snapshots.
- **Security Breaking Change (Fail-Closed Auth):** Phase 0 hardens `POST /api/v1/fixtures/live/broadcast` to **reject all requests (`503`/`401`)** unless `INTERNAL_API_SECRET` is explicitly configured in the environment.
- **v1 FastAPI & Worker Scope:** `apps/api/` and `apps/worker/` are retained as optional modules (hardened in Phase 0), while all primary user journeys (`/`, `/picks`, `/(research)/*`) run cleanly on Next.js + Python Research CLI with zero Postgres/Redis runtime requirement.

---

## 3. Reverse-Engineered Benchmark Delta (SofaScore vs LiveScore vs meBall v3)

| Dimension | SofaScore (Observed) | LiveScore (Observed) | meBall v3 Target Spec |
| :--- | :--- | :--- | :--- |
| **Desktop Grid** | Equal 2-col split (`614px` / `614px`) + right ad rail | Asymmetric 2-col (`664px` feed + `320px` rail) | **Asymmetric Split-Pane (`max-w-[1360px]`)**: Left `minmax(0, 1.35fr)` feed + Right `440px–480px` sticky **Match Inspector** (zero ads) |
| **Sticky Chrome** | `160px` 3-tier sticky header; date bar scrolls away | Nothing sticky | **Compact `56px` sticky Topbar** (`Matches`, `Picks`, `Research`, `Ctrl+K`, Theme, `TH/EN`) + **Sticky Date & Filter Strip** (`top-[57px]`) |
| **Row Anatomy** | `48px` 2-line stacked teams + inline `Odds` switch + red card badge + winner dimming | `64px` 1-line `Home [crest] 0-0 [crest] Away` + `3px` orange live left bar | **`52px` 2-line stacked teams** + **`3px` crimson live left edge bar** + inline **Verdict/Odds toggle switch** (`1X2` + `HDP`) + winner dimming + active selected-row highlight |
| **League Headers** | Collapsible (`^`/`v`) with live/total count (`1/5`) | Non-collapsible link (`>`) | **Collapsible accordion** with `live/total` counter (`1/5`) + `picks` badge + league crest/code |
| **Match Detail** | Inline right-pane preview (`Details`, `Odds`, `Lineups`, `Stats`, `AI Insights`) + `Full Page` CTA | Dedicated route only (`Info`, `Summary`, `Stats`, `Line-ups`, `Table`, `H2H`) | **Sticky Right-Pane Match Inspector** with 4 tabs: `Quant`, `Matrix`, `Stats & Events`, `Lineups` + `Open Research View` CTA (when matched in release) |
| **Empty/Default Right Pane** | Featured Match + Crowd Poll + Transfers | Search + Mini Standings | **Daily Quant Digest** (Today's Top Picks summary, Live Matches pulse, Quick League Filter) when no match is selected |

---

## 4. Target System Architecture

```mermaid
flowchart LR
    subgraph Pillar1["Pillar 1: Next.js 14 Unified Web App (apps/web)"]
        Topbar["Unified AppShell (Matches · Picks · Research · Ctrl+K)"]
        Split["Split-Pane Workstation (/)"]
        PicksUI["Track Record (/picks)"]
        ResUI["Research Preview (/(research)/*)"]

        Topbar --> Split
        Topbar --> PicksUI
        Topbar --> ResUI

        Split --> LiveAPI["/api/v1/live/matches"]
        Split --> DetailAPI["/api/v1/live/match/[id] (ESPN Summary)"]
        PicksUI --> PicksAPI["/api/v1/live/picks"]
        ResUI --> ResReader["lib/research/reader.ts"]

        LiveAPI --> Cache[("Quota-Safe Persistent Cache (.cache/live/)")]
        PicksAPI --> Cache
        Cache --> ExtProv["ESPN (Free) + Football-Data.org + Odds API"]
        LiveAPI --> Verdict["lib/live/verdict.ts (Parity-Verified S02/DC)"]
    end

    subgraph Pillar2["Pillar 2: Python Quant Research Engine (football_engine)"]
        CLI["python -m football_engine"] --> Duck[("DuckDB + Parquet (data/research/)")]
        Duck --> Quant["D03 / S02 / Dixon-Coles / Calibration / AHI"]
        Quant --> Pub["publisher.py"]
        Pub --> Rel[("Canonical Immutable Release (apps/web/data/releases/)")]
        Rel --> ResReader
        Rel -. "Elo Priors" .-> Verdict
        Parity["tests/fixtures/quant_parity.jsonl"] -. "CI Parity Gate (eps <= 1e-4)" .-> Quant
        Parity -. "CI Parity Gate (eps <= 1e-4)" .-> Verdict
    end
```

### Core Interface Contracts

1. **Extended `MatchVerdict` (`apps/web/lib/live/verdict.ts`):** Expose full quantitative breakdown alongside the clean UI pill labels so the Match Inspector can render real mathematical evidence without re-computing on the client:
   ```ts
   export interface MatchVerdict {
     verdict1x2: SimpleVerdict1x2;
     verdictHandicap: SimpleVerdictHandicap;
     isRecommended: boolean;
     quant: {
       dataSource: "ELO_AND_MARKET" | "MARKET_ONLY" | "ELO_ONLY" | "ABSTAIN";
       homeElo: number | null;
       awayElo: number | null;
       lambdaHome: number | null;
       lambdaAway: number | null;
       probs1x2: { home: number; draw: number; away: number } | null;
       marketDevig1x2: { home: number; draw: number; away: number } | null;
       over25Prob: number | null;
       bttsProb: number | null;
       fairAhiLine: number | null;
       scoreMatrix6x6: number[][] | null; // 0..5 x 0..5 normalized probabilities
     };
   }
   ```
2. **Match Detail Endpoint (`GET /api/v1/live/match/[id]`):** Accepts ESPN event ID (validates `/^[a-zA-Z0-9_-]+$/`), fetches `https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/summary?event={id}` with `revalidate: 20` (live) / `3600` (finished), and returns typed `LiveMatchDetailPayload` (`events`, `statistics`, `lineups`, `venue`, `officials`, `status`).
3. **Quota-Safe Historical Cache (`apps/web/lib/live/cache.ts`):**
   - **Settled Past Dates (`date < todayBkk` where all matches are `FINISHED` or `POSTPONED`):** Persisted to `.cache/live/schedule-{YYYY-MM-DD}.json` with `TTL = Infinity` (immutable once settled, refreshable via explicit `?force=1`).
   - **Today / Future Dates:** In-memory + Next.js `revalidate` (`30s` if live matches exist, `300s` otherwise).
   - **Impact:** Reduces `/picks` (`-4..+2` days) upstream fan-out on Football-Data.org, API-Football, and The Odds API by **~85%+**.

---

## 5. Visual Design Spec (Direction A: Precision Swiss Quant Slate)

- **Aesthetic Thesis:** High-precision financial/quant workstation tuned for 8-hour matchday scanning—zero decorative gradients, zero neon glows, zero glassmorphism blur-stacking, zero purple/indigo defaults.
- **Color Tokens (`apps/web/app/globals.css`):**
  - **Dark Mode:** Canvas `#0B0D11`, Surface `#12161D`, Elevated `#191F29`, Hairline `rgba(255,255,255,0.08)`, Primary Ink `#F3F5F8`, Muted Ink `#8B95A5`.
  - **Light Mode:** Canvas `#F6F5F0`, Surface `#FFFFFF`, Elevated `#ECEAE2`, Hairline `rgba(17,19,24,0.10)`, Primary Ink `#111318`, Muted Ink `#5A6270`.
  - **Semantic Accents:** Live Crimson `#E11D48` (dark) / `#DC2626` (light) · Quant Emerald `#10B981` / `#047857` (1X2 Picks & Win) · Tactical Amber `#F59E0B` / `#B45309` (HDP Picks & Watchlist).
- **Typography & Thai-Latin Craft:**
  - Display: `"Space Grotesk", "IBM Plex Sans Thai", sans-serif`
  - Body: `"Inter", "IBM Plex Sans Thai", sans-serif` (Latin precedes Thai)
  - Numerals: `"JetBrains Mono", ui-monospace, monospace` with `font-variant-numeric: tabular-nums`
  - Thai Rules: `letter-spacing: 0`, `line-height: 1.72`, minimum `44×44px` `.touch-target`.
- **Mandatory 5 Surface States:** Every feed, inspector tab, and picks table natively renders `Loading` (structural skeleton), `Error` (retry CTA), `Empty` (filter reset CTA), `Stale` (timestamp badge + manual refresh), and `Insufficient Data / Abstain` (explicit reason badge, never fabricated probabilities).

---

## 6. Phased Execution Plan (5 Self-Contained Phases)

### Phase 0: Security, Infra & Quota Hardening (Foundation)
- **[MODIFY]** `apps/api/routers/fixtures.py` — Fail closed on `POST /api/v1/fixtures/live/broadcast` (`503` if `INTERNAL_API_SECRET` unset, `401` with `hmac.compare_digest` on mismatch).
- **[MODIFY]** `tests/test_sse_live.py` & `.env.example` — Test fail-closed `503` and document `INTERNAL_API_SECRET`, `MEBALL_LIVE_CACHE_DIR`.
- **[NEW]** `infrastructure/docker/Dockerfile.api` & **[MODIFY]** `docker-compose.yml` — Add working Python 3.11 slim Dockerfile for `api` service.
- **[NEW]** `apps/web/lib/live/cache.ts` & **[MODIFY]** `apps/web/lib/live/schedule.ts`, `apps/web/app/api/v1/live/matches/route.ts`, `.gitignore` — Persist settled past-date schedules (`date < todayBkk`) and skip paid-quota Odds API calls for finished dates.
- **Verification:** `python -m pytest tests/test_sse_live.py tests/test_api_endpoints.py -v` + `npm --prefix apps/web run typecheck` + `npm --prefix apps/web run lint`.

### Phase 1: Quant Parity & Canonical Release Unification
- **[MODIFY]** `apps/web/lib/live/verdict.ts` — Upgrade matrix grid to `8×8` (`max_goals=8`), add league-aware $\rho$ defaults, Shin de-vig parity, and populate `MatchVerdict.quant`.
- **[NEW]** `tests/fixtures/quant_parity.jsonl` & `tests/test_quant_parity.py` — Cross-language parity assertions within $\epsilon \le 10^{-4}$ (and `ABSTAIN` when inputs missing).
- **[MODIFY]** `football_engine/research/publisher.py` & `apps/web/lib/research/reader.ts` — Standardize on `apps/web/data/releases` as canonical publish output.
- **Verification:** `python -m pytest tests/test_quant_parity.py tests/test_research_publisher.py -q` + `npm --prefix apps/web run typecheck`.

### Phase 2: Unified AppShell & Hybrid Split-Pane Workstation UI
- **[MODIFY]** `apps/web/app/globals.css` — Refine dark/light palette tokens to *Precision Swiss Quant Slate* + `.live-edge-bar`.
- **[MODIFY]** `apps/web/components/live/AppShell.tsx` — Expand desktop container (`max-w-[1360px]`), 3-tab navigation (`Matches`, `Picks`, `Research`), and `Ctrl+K` quick-search trigger.
- **[MODIFY]** `apps/web/components/live/LiveMatchesApp.tsx` & `apps/web/components/live/MatchRow.tsx` — 2-column split-pane grid, sticky date/filter bar (`top-[57px]`), inline `Odds / Picks` switch, `52px` stacked 2-line rows, `3px` crimson live left edge bar, collapsible league headers (`live/total`), and selected-row state.
- **[NEW]** `apps/web/components/live/QuickSearchModal.tsx` — Keyboard-driven (`Ctrl+K` / `Esc`) instant filter modal.
- **Verification:** `npm --prefix apps/web run typecheck` + `npm --prefix apps/web run lint` + `medesign lint` (`qScore >= 75.0`).

### Phase 3: Sticky Match Inspector & Live ESPN Match Summary API
- **[NEW]** `apps/web/lib/live/matchDetail.ts` & `apps/web/app/api/v1/live/match/[id]/route.ts` — Strict ID validation + ESPN Summary adapter (`events`, `statistics`, `lineups`, `venue`, `officials`).
- **[NEW]** `apps/web/components/live/MatchInspectorPanel.tsx` & `apps/web/components/live/DailyQuantDigest.tsx` — Default right-pane digest + 4-tab sticky Inspector (`Quant`, `Matrix`, `Stats & Events`, `Lineups`) with mobile slide-over drawer on `< lg`.
- **Verification:** `npm --prefix apps/web run typecheck` + `npm --prefix apps/web run build`.

### Phase 4: `/picks` Upgrade, E2E & Design Doc
- **[MODIFY]** `apps/web/components/live/PicksSummaryApp.tsx` — Click-to-inspect drawer + cache freshness indicator.
- **[NEW]** `apps/web/tests/live-workstation.spec.ts` — Playwright E2E at `1440×900` and `390×844` (split-pane, drawer, `44px` touch targets, dual theme, `TH/EN`, zero overflow).
- **[MODIFY]** `docs/DESIGN.md` — Persist locked *Precision Swiss Quant Slate* tokens and layout spec.
- **Verification:** `npm --prefix apps/web run test` + `python -m pytest tests/ -q`.
