"""meBall 2.0 Local-First Football Quant Research Package.

Strictly decoupled from FastAPI, SQLAlchemy, and v1.2 live serving.
"""

from football_engine.research.contracts import (
    AHISettlementRow,
    CanonicalFixture,
    CanonicalTeam,
    ExperimentRunSummary,
    FixtureRevision,
    ForecastRecord,
    QuarantineRecord,
    ReleaseManifest,
    ResultRevision,
    ScoreDistributionPayload,
    SourceManifest,
)

__all__ = [
    "AHISettlementRow",
    "CanonicalFixture",
    "CanonicalTeam",
    "ExperimentRunSummary",
    "FixtureRevision",
    "ForecastRecord",
    "QuarantineRecord",
    "ReleaseManifest",
    "ResultRevision",
    "ScoreDistributionPayload",
    "SourceManifest",
]
