# meBall — Football Quant Intelligence Platform

> Evidence-driven football modeling, Dixon-Coles bivariate distributions, dynamic ratings, and real-time intelligence.

[![Python](https://img.shields.io/badge/python-3.11%20%7C%203.12%20%7C%203.14-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-14+-black.svg)](https://nextjs.org/)
[![Test Suite](https://img.shields.io/badge/pytest-passing-success.svg)](tests/)

---

## 1. Overview

meBall is an industrial-grade football quantitative analytics and forecasting engine.
Unlike prediction tipsters or subjective commentary sites, meBall derives every probability directly from mathematical distributions (Dixon-Coles bivariate Poisson, dynamic Elo rating systems, time-decay form analysis, and market de-vigging algorithms).

### Key Modules
- **Dynamic Elo (M1)**: Venue-adjusted rating updates with non-linear goal difference scaling.
- **Dixon-Coles Model (M4)**: Low-score dependency parameter $\tau_{x,y}(\lambda_H, \lambda_A, \rho)$ over an $(N \times N)$ score matrix.
- **Score Matrix Derivations**: Mathematically coherent $1\text{X}2$, Over/Under totals, BTTS, clean sheets, and exact score probabilities.
- **Market De-vigging**: Proportional and Shin's informed-trader methods for margin extraction.
- **Evaluation & Backtesting**: Chronological walk-forward validation with Brier score, RPS, Log Loss, and Expected Calibration Error (ECE).
- **FastAPI Backend**: Modern async `/api/v1` service with Pydantic validation.
- **Bilingual Web Dashboard**: Next.js dashboard complying with Thai-Latin typography standards and 44px WCAG touch targets.

---

## 2. Quickstart

### Prerequisites
- Python 3.11+
- Node.js 20+

### Installation & Test Execution

```bash
# Clone and enter workspace
cd meball

# Run python unit tests
python -m pytest tests/ -v

# Start FastAPI server
python -m uvicorn apps.api.main:app --reload --port 8000
```

### Documentation
- [Master Blueprint](docs/MASTER_BLUEPRINT.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Model Catalog & Mathematical Specifications](docs/MODEL_SPEC.md)
- [API Specification](docs/API_SPEC.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Backtesting Framework](docs/BACKTESTING.md)
- [UI Design System](docs/UI_DESIGN_SYSTEM.md)
- [Development Roadmap](docs/ROADMAP.md)


---

## Project Structure

```text
meball/
├── apps/             # Web frontend and FastAPI backend
├── data/             # Datasets and fixtures
├── database/         # Schema and migrations
├── docs/             # Blueprints, specs, and design docs
├── football_engine/  # Core prediction & analytics engine
└── tests/            # Automated tests
```

## License

MIT License — see [LICENSE](LICENSE).
