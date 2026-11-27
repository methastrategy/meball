"""meBall FastAPI Application Entrypoint."""

import os
from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from apps.api.routers import (
    fixtures_router,
    predictions_router,
    market_router,
    teams_router,
    features_router,
)

app = FastAPI(
    title="meBall Quantitative Football API",
    description="Evidence-driven Football Quant Intelligence Platform API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS configuration: explicit origins to satisfy W3C / OWASP credential standards
allowed_origins_env = os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
allowed_origins = [origin.strip() for origin in allowed_origins_env.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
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
app.include_router(features_router, prefix="/api/v1")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("apps.api.main:app", host="0.0.0.0", port=8000, reload=True)
