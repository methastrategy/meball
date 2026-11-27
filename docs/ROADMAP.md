# meBall — 12-Phase Development Roadmap

| Phase | Milestone Name | Key Deliverables | Acceptance Verification Gate |
|---|---|---|---|
| **Phase 1** | **Foundation & Architecture** | Monorepo layout, Docker, CI, AGENTS.md, Core contracts | Python test runner passing; clean container orchestration |
| **Phase 2** | **Data Integration** | Canonical provider contracts, API-Football & sandbox adapters | Deterministic fixture ingestion & entity resolution |
| **Phase 3** | **Data Warehouse** | PostgreSQL schemas, migrations, temporal feature snapshots | Immutability check constraints verified; zero lookahead |
| **Phase 4** | **Baseline Quant Engine** | Dynamic Elo (M1), Dixon-Coles (M4), Bivariate Poisson | $1X2$ probabilities and score matrices sum to 1.0 $\pm 10^{-5}$ |
| **Phase 5** | **Advanced Feature Store** | Opponent residuals, time decay half-lives, player impact | Point-in-time snapshot generator with audit proof |
| **Phase 6** | **Backtesting & Evaluation** | Chronological walk-forward test harness, Brier, RPS, ECE | Out-of-sample benchmark report beats naive baseline |
| **Phase 7** | **Web Application & UI** | Next.js Dashboard, bilingual Thai/Latin, 44px touch targets | Responsive UI passes Lighthouse & WCAG 2.2 AA audit |
| **Phase 8** | **Live Football Center** | Event ingestion, match clock, VAR reversal state handler | Resilient reconnects; zero crash on out-of-order events |
| **Phase 9** | **Live Conditional Model** | Real-time score state conditioning & intensity decay | Held-out in-play validation proves superiority over static |
| **Phase 10** | **News Intelligence** | Structured fact extraction, source citations, LLM analyst | 100% cited facts; zero prompt injection vulnerability |
| **Phase 11** | **ML Ensemble & Market** | Shin de-vigging, market discrepancy, gradient boosting | Calibrated multi-track prediction (`FOOTBALL_ONLY` vs `MARKET`) |
| **Phase 12** | **Production Hardening** | Security audits, rate-limit defense, automated DB backup | Complete disaster recovery & pen-test checklist sign-off |
