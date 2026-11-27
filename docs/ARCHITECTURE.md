# meBall — System Architecture Specification

## 1. Executive Summary

meBall is architected as an evidence-driven Football Quant Intelligence Platform. It combines statistical modeling (Dynamic Elo, Dixon-Coles bivariate Poisson, time-decay form analysis), machine learning ensembles, real-time match event processing, and quantitative market de-vigging.

The system enforces a strict separation between mathematical prediction pipelines and narrative explanations (LLM).

## 2. High-Level Topology

```mermaid
flowchart TD
    subgraph Data Layer
        P1[API-Football]
        P2[Football-Data.org]
        P3[Historical CSVs]
        M1[The Odds API / Market]
    end

    subgraph Ingestion & Processing
        ING[Ingestion Pipeline]
        NORM[Normalization & Entity Resolution]
        FS[Point-in-Time Feature Store]
    end

    subgraph Storage
        PG[(PostgreSQL Relational DB)]
        REDIS[(Redis Cache & Queue)]
    end

    subgraph Quantitative Engine
        ELO[M1: Dynamic Elo]
        DC[M4: Dixon-Coles Bivariate Poisson]
        CAL[M11: Probability Calibration]
        ENS[M9: Model Ensemble]
        DEVIG[Market De-vigging / Shin]
    end

    subgraph Service Layer
        API[FastAPI v1 REST & SSE]
        WORKER[Background Workers & Schedulers]
    end

    subgraph Presentation Layer
        WEB[Next.js App Router Web UI]
    end

    P1 & P2 & P3 & M1 --> ING
    ING --> NORM --> FS
    FS --> PG
    FS --> ELO & DC
    ELO & DC --> CAL --> ENS
    DEVIG --> ENS
    ENS --> PG
    PG --> API
    REDIS <--> API & WORKER
    API --> WEB
```

## 3. Core Architectural Decisions (ADR)

### ADR-001: Modular Monolith vs Microservices
- **Decision**: Start as a clean modular monolith with independent processes (apps/api, apps/web, apps/worker, football_engine).
- **Rationale**: Eliminates premature network serialization latency, distributed transaction overhead, and deployment complexity while preserving domain boundaries.

### ADR-002: Mathematical Engine Isolation (`football_engine`)
- **Decision**: The quantitative engine is implemented as a pure Python library with zero dependencies on web frameworks or databases.
- **Rationale**: Allows 100% deterministic unit testing of mathematical distributions, vectorized evaluations, and reproducibility across backtesting and live inference.

### ADR-003: Joint Score Distribution as Single Source of Truth
- **Decision**: All match probabilities (1X2, Over/Under totals, Both Teams To Score, Asian Handicap, Exact Scores) must be derived by summing the joint probability mass matrix $P(x, y)$ computed by the calibrated Dixon-Coles model.
- **Rationale**: Prevents conflicting outcomes (e.g. a model predicting 2-1 as top score while predicting Under 2.5 goals or Away win).

### ADR-004: Point-in-Time Feature Store & Immutable Predictions
- **Decision**: Every prediction record must reference a unique `feature_snapshot_id` and specify `data_cutoff_at <= predicted_at`. Predictions are write-once and immutable.
- **Rationale**: Complete auditability, prevention of data leakage in backtesting, and full post-match evaluation transparency.

### ADR-005: Decoupled SofaScore-Grade Live Score & Match Centre Engine
- **Decision**: Architect a dedicated Live Match Centre subsystem that processes real-time match events (goals, cards, substitutions, VAR reviews), comparative in-play statistics, attack momentum, 2D tactical pitch lineups with live player ratings, and virtual live standings — completely decoupled from prediction inference.
- **Rationale**: Fans and quants demand real-time situational awareness (like SofaScore/FotMob). By keeping live descriptive match facts strictly separated from predictive distributions, users get instant live score tracking with zero latency, while quant models consume validated event deltas to adjust in-play goal intensities without circular feedback.

## 4. Ingestion & Realtime Engine

1. **Scheduled Polling**: Pre-match predictions are regenerated at $T-24h$, $T-6h$, $T-1h$, and upon receipt of confirmed starting lineups ($T-45m$).
2. **Realtime Feed**: During active fixtures, match event deltas (goals, red cards, substitutions, VAR reversals) are ingested every 15-30s.
3. **Failover & Circuit Breakers**: Automatic provider fallback with exponential backoff and jitter. If live feeds fail, the UI displays explicit `STALE` status with the last verified timestamp.
4. **SofaScore-Grade In-Play Fanout**: Server-Sent Events (SSE) and WebSocket streams fan out live scores, clock ticks, event timelines, comparative stat bars, momentum points, and live standings to thousands of concurrent users with sub-second latency.
