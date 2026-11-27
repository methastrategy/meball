# meBall — Agent Operating Rules & Architecture Standards

Reference: `C:\Users\hotme\.gemini\AGENTS.md` and `.agents/rules/`
Project Root: `D:\METHA\Projects\meWebapps\meball`
Specification: `docs/MASTER_BLUEPRINT.md`

---

## 1. Project Invariants

- **Role & Identity**: meBall is a professional, evidence-driven Football Quant Intelligence Platform. It is NOT a generic prediction or betting tips site.
- **Strict Evidence Separation**: Mathematical predictions, probability distributions, and statistical models MUST remain strictly decoupled from LLM narrative generation.
- **Zero Hallucination / Fabrication**: Never fabricate football data, team ratings, match events, prediction probabilities, or model accuracy metrics.
- **Temporal Integrity (Point-in-Time Provenance)**: Every feature snapshot, prediction run, and evaluation record MUST carry strict `observed_at`, `effective_from`, and `data_cutoff_at` timestamps. Backtesting MUST strictly prevent future leakage (closing prices, future lineups, post-match statistics).
- **Mathematical Coherence**:
  - $P(\text{Home}) + P(\text{Draw}) + P(\text{Away}) = 1.0 \pm 10^{-5}$
  - Score matrix probabilities $P(x, y) \ge 0$ and $\sum_{x=0}^N \sum_{y=0}^N P(x, y) = 1.0 \pm 10^{-5}$
  - Over/Under, BTTS, Goal Difference must be derived directly from the joint score distribution, never computed as disjoint conflicting heuristics.
- **Abstention Policy**: When data coverage or model calibration is below minimum thresholds, output explicit `ABSTAIN` status with actionable reason codes rather than low-confidence speculation.

---

## 2. Directory Layout & Seam Lockdown

```text
meball/
  apps/
    api/                 # FastAPI REST and SSE endpoints (/api/v1)
    web/                 # Next.js 14+ UI with Tailwind, TypeScript, shadcn/ui
    worker/              # Background workers, Celery/Redis tasks, scheduler
  football_engine/       # Pure quantitative core (Zero UI, fully testable)
    contracts/           # Pydantic data schemas & provider protocols
    normalization/       # Odds conversions, de-vigging, timezone handling
    features/            # Opponent residuals, time-decay form, lineup impact
    models/              # Dynamic Elo, Dixon-Coles, Poisson, Calibration
    prediction/          # Unified orchestrator & immutable prediction snapshots
    evaluation/          # Chronological walk-forward, Brier score, RPS, Log Loss
    providers/           # API-Football, Football-Data.org, Sandbox adapters
  docs/                  # Architecture, blueprints, specifications
  tests/                 # Pytest test suite with 100% core coverage
```

---

## 3. UI/UX & Design Standards

- **Typography Stack**: `"Inter", "IBM Plex Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif`. Latin fonts must precede Thai fonts.
- **Thai Typography Rules**: `letter-spacing: 0`, `line-height >= 1.7`, `font-size: 105-110%` relative to English body.
- **Touch Targets**: Minimum 44x44px interactive bounding box.
- **Surface States**: Every view must natively handle 5 states: `Loading`, `Error`, `Empty`, `Stale`, and `Insufficient Data / Abstain`.
- **Timezone**: Presentation in `Asia/Bangkok` (UTC+7); underlying storage in ISO 8601 UTC.

---

## 4. Verification Standards

Before committing any milestone:
1. Run full test suite: `python -m pytest tests/`
2. Validate probability invariants and mathematical constraints across all models.
3. Verify no secrets or credentials leaked in code, configs, or logs.
