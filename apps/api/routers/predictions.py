"""Predictions router."""

from fastapi import APIRouter, HTTPException, Query
from football_engine.contracts.models import LineupStatus, PredictionResult
from football_engine.prediction.engine import FootballPredictionEngine
from football_engine.providers.sandbox import SandboxFootballProvider

router = APIRouter(prefix="/predictions", tags=["predictions"])
provider = SandboxFootballProvider()
prediction_engine = FootballPredictionEngine()


@router.get("/{fixture_id}", response_model=PredictionResult)
async def get_fixture_prediction(
    fixture_id: str,
    lineup_status: LineupStatus = Query(default=LineupStatus.PREDICTED),
    home_elo: float = Query(default=1550.0, ge=1000.0, le=2500.0),
    away_elo: float = Query(default=1500.0, ge=1000.0, le=2500.0),
    data_coverage_score: float = Query(default=0.92, ge=0.0, le=1.0),
):
    """Generate or retrieve point-in-time quantitative prediction for a fixture."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")

    result = prediction_engine.predict_fixture(
        fixture=fixture,
        home_elo=home_elo,
        away_elo=away_elo,
        lineup_status=lineup_status,
        data_coverage_score=data_coverage_score,
    )
    return result
