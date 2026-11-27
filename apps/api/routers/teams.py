"""Teams router."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from football_engine.contracts.models import Team
from football_engine.providers.sandbox import SandboxFootballProvider

router = APIRouter(prefix="/teams", tags=["teams"])
provider = SandboxFootballProvider()


class TeamRatingsResponse(BaseModel):
    team: Team
    elo_rating: float
    attack_rating: float
    defense_rating: float
    form_residual_5m: float


@router.get("/{team_id}", response_model=Team)
async def get_team(team_id: str):
    """Retrieve team profile."""
    team = await provider.get_team_profile(team_id)
    if not team:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
    return team


@router.get("/{team_id}/ratings", response_model=TeamRatingsResponse)
async def get_team_ratings(team_id: str):
    """Retrieve quantitative ratings for a team."""
    team = await provider.get_team_profile(team_id)
    if not team:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")

    # Sample calibrated baseline ratings
    baseline_ratings = {
        "ARS": (1740.0, 1.42, 0.78, 0.22),
        "MCI": (1795.0, 1.55, 0.74, 0.28),
        "LIV": (1755.0, 1.48, 0.81, 0.25),
        "CHE": (1660.0, 1.25, 0.95, -0.05),
        "RMA": (1810.0, 1.60, 0.76, 0.30),
        "BAY": (1780.0, 1.58, 0.80, 0.20),
    }

    elo, att, dfn, form = baseline_ratings.get(team_id, (1500.0, 1.0, 1.0, 0.0))

    return TeamRatingsResponse(
        team=team,
        elo_rating=elo,
        attack_rating=att,
        defense_rating=dfn,
        form_residual_5m=form,
    )
