"""Market benchmark & odds de-vigging router."""

from typing import Dict, Literal
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from football_engine.contracts.models import MarketDeVigResult, OddsFormat
from football_engine.normalization.odds import (
    convert_to_decimal_odds,
    devig_proportional,
    devig_shin,
)

router = APIRouter(prefix="/market", tags=["market"])


class DeVigRequest(BaseModel):
    odds_format: OddsFormat = OddsFormat.DECIMAL
    home_odds: float = Field(gt=0.0)
    draw_odds: float = Field(gt=0.0)
    away_odds: float = Field(gt=0.0)
    method: Literal["proportional", "shin"] = "shin"


@router.post("/devig", response_model=MarketDeVigResult)
async def devig_odds(req: DeVigRequest):
    """Normalize and de-vig bookmaker 1X2 odds using Proportional or Shin's method."""
    try:
        dec_home = convert_to_decimal_odds(req.home_odds, req.odds_format)
        dec_draw = convert_to_decimal_odds(req.draw_odds, req.odds_format)
        dec_away = convert_to_decimal_odds(req.away_odds, req.odds_format)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    odds_dict = {
        "home": dec_home,
        "draw": dec_draw,
        "away": dec_away,
    }

    try:
        if req.method == "shin":
            return devig_shin(odds_dict)
        else:
            return devig_proportional(odds_dict)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"De-vigging calculation failed: {str(e)}")
