"""Fixtures router."""

from datetime import date, datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from football_engine.contracts.models import Fixture
from football_engine.providers.sandbox import SandboxFootballProvider

router = APIRouter(prefix="/fixtures", tags=["fixtures"])
provider = SandboxFootballProvider()


class FixturesResponse(BaseModel):
    query_date: str
    total: int
    fixtures: List[Fixture]


@router.get("", response_model=FixturesResponse)
async def list_fixtures(
    target_date: Optional[str] = Query(default=None, description="Format YYYY-MM-DD"),
    league_id: Optional[str] = Query(default=None),
):
    """Retrieve fixtures scheduled for a specific date."""
    if target_date:
        try:
            parsed_date = date.fromisoformat(target_date)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")
    else:
        parsed_date = datetime.now(timezone.utc).date()

    fixtures = await provider.get_fixtures(target_date=parsed_date, league_id=league_id)
    return FixturesResponse(
        query_date=parsed_date.isoformat(),
        total=len(fixtures),
        fixtures=fixtures,
    )


@router.get("/live", response_model=List[Fixture])
async def list_live_matches():
    """Retrieve currently in-play live fixtures."""
    return await provider.get_live_matches()


@router.get("/{fixture_id}", response_model=Fixture)
async def get_fixture(fixture_id: str):
    """Retrieve match details for a specific fixture."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return fixture
