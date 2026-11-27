# meBall — Product Requirements Document (PRD)

## 1. Product Objectives

meBall delivers high-conviction, mathematically verified football intelligence for analysts, quantitative researchers, and football enthusiasts. It eliminates intuition-driven bias and provides calibrated probabilities alongside transparent audit trails.

## 2. Core Functional Requirements

### FR-01: Live Football Center
- Real-time scoreline, match clock, stoppage time, and events (goals, cards, VAR decisions).
- Probability timeline tracking home/draw/away shifts minute-by-minute.
- Graceful handling of suspended, postponed, and abandoned matches.

### FR-02: Pre-match Quantitative Forecasting
- Calibrated 1X2 probabilities satisfying $\sum P = 1.0$.
- Expected Goals (xG) forecasts for Home and Away teams.
- Dixon-Coles bivariate score distribution matrix up to $7 \times 7$.
- Derivative markets: Over/Under 1.5, 2.5, 3.5; Both Teams To Score (BTTS); Clean Sheet.
- Uncertainty indicator and Lineup certainty status (`CONFIRMED`, `PROBABLE`, `PREDICTED`, `UNKNOWN`).

### FR-03: Team & Player Intelligence
- Dynamic Elo ratings with venue adjustments and goal-difference scaling.
- Form decomposition: last 5/10 matches with opponent difficulty residuals ($r_i = S_i - E_i$).
- Key player availability analysis and expected contribution shrinkage.

### FR-04: Market Benchmark & De-vigging
- Real-time decimal odds intake.
- Normalized market-implied probabilities using proportional and Shin's informed-trader de-vigging.
- Discrepancy delta between Football-Only model and Market-Aware consensus.

### FR-05: Backtesting & Model Evaluation Lab
- Chronological walk-forward validation across historical seasons.
- Multi-metric evaluation: Multiclass Brier Score ($BS$), Ranked Probability Score ($RPS$), Log Loss, Expected Calibration Error ($ECE$), and Goals MAE.
- Reliability diagrams with sample size bins and confidence intervals.

### FR-06: News Intelligence & Context
- Sourced, timestamped team news with entity extraction (injuries, suspensions, tactical notes).
- Strict prompt-injection safeguards: news text is untrusted data.
- LLM outputs only qualitative analysis with mandatory citations, never altering statistical parameters.

## 3. Non-Functional Requirements

- **Performance**: API p95 response time $< 100\text{ms}$ for cached predictions; $< 500\text{ms}$ for real-time model derivation.
- **Reliability**: 99.9% uptime target; graceful degradation with `STALE` indicator when external APIs throttle.
- **Security**: Strict input validation with Pydantic; least-privilege DB access; no secrets in frontend bundles; zero eval/shell injections.
- **Localization**: Native bilingual support (Thai & English) with Asia/Bangkok display and ISO 8601 UTC storage.
- **Accessibility**: Compliance with WCAG 2.2 AA standards, 44px minimum touch targets, high-contrast color palettes.
