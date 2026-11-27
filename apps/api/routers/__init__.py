"""API routers."""

from apps.api.routers.fixtures import router as fixtures_router
from apps.api.routers.predictions import router as predictions_router
from apps.api.routers.market import router as market_router
from apps.api.routers.teams import router as teams_router
from apps.api.routers.features import router as features_router

__all__ = [
    "fixtures_router",
    "predictions_router",
    "market_router",
    "teams_router",
    "features_router",
]
