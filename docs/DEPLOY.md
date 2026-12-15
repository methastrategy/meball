# meBall Deployment & Operations Guide

This guide covers running meBall locally, deploying the full Docker Compose stack, operating the production Vercel frontend (`https://meball.vercel.app/`), and scheduling automated Paper-Trading Shadow Ledger reconciliation.

---

## 1. Environment Variables

Copy `.env.example` (root) and `apps/web/.env.local.example` (web) before starting:

| Variable | Scope | Required | Description |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | API | Docker/Prod | PostgreSQL connection string (`postgresql://...`) |
| `REDIS_URL` | API | Docker/Prod | Redis URL for caching / worker queues |
| `INTERNAL_API_SECRET` | API | Prod | Shared secret for internal service calls |
| `MEBALL_API_URL` | Web | Optional | Backend FastAPI base URL (defaults to bundled static/live mode if unset) |
| `MEBALL_LIVE_CACHE_DIR` | Web | Optional | Directory for settled-day `schedule-YYYY-MM-DD.json` cache & Rolling Elo |
| `MEBALL_LEDGER_PATH` | Web | Optional | Path to append-only `paper_ledger.jsonl` shadow ledger |
| `FOOTBALL_DATA_ORG_API_KEY` | Web | Optional | Enriches live schedule beyond free ESPN feeds |
| `API_FOOTBALL_KEY` | Web | Optional | Optional secondary live fixture provider |
| `THE_ODDS_API_KEY` | Web | Optional | Optional pre-match 3-way odds enrichment |

---

## 2. Local Development

### Python Quant Core & API
```bash
python -m pip install -e ".[dev]"
uvicorn apps.api.main:app --reload --port 8000
```

### Next.js Web Workstation (`apps/web`)
```bash
npm --prefix apps/web ci
npm --prefix apps/web run dev
```

Open `http://localhost:3000/` (Live Workstation), `http://localhost:3000/picks` (Picks & Shadow Ledger), and `http://localhost:3000/backtests` (Research).

---

## 3. Production Docker Compose Stack

Build and launch PostgreSQL, Redis, FastAPI (`api:8000`), and Next.js (`web:3000`) with persistent volumes for settled-day cache (`web_cache`) and paper-trading ledger (`web_data`):

```bash
docker compose up -d --build
```

Verify service health:
```bash
docker compose ps
curl -fsS http://127.0.0.1:3000/api/v1/live/ledger
```

---

## 4. Vercel Production Deployment (`meball.vercel.app`)

- **Root Directory:** `apps/web`
- **Build Command:** `npm run build` (uses standard Next.js output; `NEXT_STANDALONE` is only set inside Docker)
- **Bundled Research Priors:** `apps/web/next.config.js` includes `outputFileTracingIncludes: { "/*": ["./data/releases/**/*"] }` so `active.json`, `teams/index.json`, and `model/priors.json` are bundled into serverless functions.
- **Live Training Release:** `python -m football_engine publish --dataset-version fd-uk-v5 --release-id rel-fd-uk-v5 --live-priors-only` publishes the compact training index under `apps/web/data/releases/live-priors`. Its source manifest lists the eight domestic leagues admitted from Football-Data.co.uk. The eleven-league live schedule also covers UCL, UEL, and UECL. Those three competitions have no competition-specific CSVs in this training release.
- **Read-Only Filesystem Handling:** On Vercel (`VERCEL=1`), `/var/task` is read-only. Both `apps/web/lib/live/cache.ts` and `apps/web/lib/live/ledger.ts` automatically fall back to `os.tmpdir()/meball` (with in-memory resilience) so 1-click **Sync & Reconcile** and settled-day caching work without crashing. For durable multi-day paper-trading ledger persistence, run the Docker stack or set `MEBALL_LEDGER_PATH` on a persistent host.

---

## 5. Automated Shadow Ledger Sync

Apply [Supabase migration 002](../supabase/migrations/002_meball_v5_clv.sql) to the
configured Supabase database to persist the four CLV values remotely. Before
migration, ordinary ledger writes fall back to the prior schema and CLV remains
available only in the local ledger. Existing rows with missing CLV keep nulls.

CLV compares the captured decimal price with ESPN's explicitly labeled closing
quote for the same selection. The market feed at capture may differ from the
closing feed. Handicap CLV also requires the same signed line. Missing prices,
changed lines, and old handicap picks without a recorded capture price are
excluded from CLV averages.

Run the PowerShell operational script against local or production endpoints:

```powershell
# Local / Docker
.\scripts\sync-ledger.ps1 -BaseUrl "http://localhost:3000"

# Production Vercel
.\scripts\sync-ledger.ps1 -BaseUrl "https://meball.vercel.app"
```

Recommended cadence:
- **Pre-kickoff capture:** Every 3 hours (captures newly published upcoming picks idempotently).
- **Post-match reconciliation:** Daily at `09:00 Asia/Bangkok` (reconciles `-2d..0d` finished fixtures and updates ROI, Brier, and Log Loss).

---

## 6. Verification Gates

Before shipping changes:
```powershell
python -m pytest tests/ -q
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run build
npm --prefix apps/web run test
```
