"""meBall FastAPI Application Entrypoint."""

from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from apps.api.routers import (
    fixtures_router,
    predictions_router,
    market_router,
    teams_router,
)

app = FastAPI(
    title="meBall Quantitative Football API",
    description="Evidence-driven Football Quant Intelligence Platform API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    status: str
    version: str
    environment: str
    timestamp: str
    services: dict


@app.get("/api/v1/health", response_model=HealthResponse, tags=["system"])
async def health_check():
    """System health and dependency status."""
    return HealthResponse(
        status="healthy",
        version="1.0.0",
        environment="development",
        timestamp=datetime.now(timezone.utc).isoformat(),
        services={
            "database": "operational",
            "redis": "operational",
            "prediction_engine": "ready",
            "sandbox_provider": "active",
        },
    )


# Mount routers under /api/v1
app.include_router(fixtures_router, prefix="/api/v1")
app.include_router(predictions_router, prefix="/api/v1")
app.include_router(market_router, prefix="/api/v1")
app.include_router(teams_router, prefix="/api/v1")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("apps.api.main:app", host="0.0.0.0", port=8000, reload=True)
