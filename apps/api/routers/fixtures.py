"""Fixtures router with real-time SSE stream."""

import asyncio
from datetime import date, datetime, timezone
import hmac
import json
import os
import time
from typing import Any, AsyncGenerator, Dict, List, Optional
from fastapi import APIRouter, Header, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from football_engine.contracts.models import (
    AttackMomentumPoint,
    Fixture,
    InPlayMatchStatistics,
    MatchCenterResponse,
    MatchEvent,
    MatchLineupsResponse,
)
from football_engine.providers.sandbox import SandboxFootballProvider
from apps.api.services.live_stream import live_stream_manager

router = APIRouter(prefix="/fixtures", tags=["fixtures"])
provider = SandboxFootballProvider()


class FixturesResponse(BaseModel):
    query_date: str
    total: int
    fixtures: List[Fixture]


class BroadcastPayload(BaseModel):
    event_type: str = "score_update"
    data: Dict[str, Any]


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


@router.get("/live/stream")
async def stream_live_fixtures(
    request: Request,
    last_event_id: Optional[str] = Header(default=None, alias="Last-Event-ID"),
    last_event_id_query: Optional[str] = Query(default=None, alias="last_event_id"),
    heartbeat_seconds: float = Query(default=15.0, ge=0.05, le=60.0),
    max_events: Optional[int] = Query(default=None, ge=1, description="Optional limit of events before closing stream"),
):
    """
    Server-Sent Events (SSE) endpoint broadcasting real-time match events.
    Supports heartbeat, client reconnect via Last-Event-ID, and bounded event replay.
    """
    effective_last_id_str = last_event_id or last_event_id_query
    parsed_last_id: Optional[int] = None
    if effective_last_id_str:
        try:
            parsed_last_id = int(effective_last_id_str)
        except ValueError:
            pass

    async def event_generator() -> AsyncGenerator[str, None]:
        queue = await live_stream_manager.register_subscriber()
        sent_events = 0
        last_heartbeat_time = time.monotonic()
        last_sent_event_id: Optional[int] = None
        try:
            # 1. Determine whether reconnect is valid or if snapshot is needed
            needs_snapshot = False
            if parsed_last_id is None:
                needs_snapshot = True
            elif parsed_last_id > live_stream_manager.current_event_id:
                # Client ID is from a previous server lifecycle (server restarted)
                needs_snapshot = True
            elif (
                live_stream_manager.oldest_event_id is not None
                and parsed_last_id < live_stream_manager.oldest_event_id - 1
            ):
                # Replay buffer truncated past events -> resynchronize with snapshot
                needs_snapshot = True

            if needs_snapshot:
                live_matches = await provider.get_live_matches()
                serialized = [m.model_dump(mode="json") for m in live_matches]
                yield f"id: 0\nevent: snapshot\ndata: {json.dumps(serialized)}\n\n"
                sent_events += 1
                if max_events is not None and sent_events >= max_events:
                    return
            else:
                # Replay past events since parsed_last_id
                replayed_events = live_stream_manager.get_events_since(parsed_last_id)
                for evt in replayed_events:
                    payload = json.dumps(evt.data)
                    yield f"id: {evt.id}\nevent: {evt.event}\ndata: {payload}\n\n"
                    last_sent_event_id = evt.id
                    sent_events += 1
                    if max_events is not None and sent_events >= max_events:
                        return

            # 2. Stream ongoing events with heartbeat ping & prompt disconnect detection
            check_interval = min(heartbeat_seconds, 0.2)
            while True:
                if max_events is not None and sent_events >= max_events:
                    break
                if await request.is_disconnected():
                    break

                try:
                    evt = await asyncio.wait_for(queue.get(), timeout=check_interval)
                    if last_sent_event_id is not None and evt.id <= last_sent_event_id:
                        continue
                    payload = json.dumps(evt.data)
                    yield f"id: {evt.id}\nevent: {evt.event}\ndata: {payload}\n\n"
                    last_sent_event_id = evt.id
                    sent_events += 1
                    last_heartbeat_time = time.monotonic()
                except asyncio.TimeoutError:
                    now = time.monotonic()
                    if now - last_heartbeat_time >= heartbeat_seconds:
                        ping_data = json.dumps({"timestamp": datetime.now(timezone.utc).isoformat()})
                        yield f"event: ping\ndata: {ping_data}\n\n"
                        sent_events += 1
                        last_heartbeat_time = now
        finally:
            await live_stream_manager.unregister_subscriber(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/live/broadcast", tags=["fixtures"])
async def broadcast_live_event(
    payload: BroadcastPayload,
    x_internal_secret: Optional[str] = Header(default=None, alias="X-Internal-Secret"),
):
    """Internal / worker endpoint to broadcast a live match event."""
    expected_secret = (os.getenv("INTERNAL_API_SECRET") or "").strip()
    if not expected_secret:
        raise HTTPException(
            status_code=503,
            detail="Internal broadcast secret is not configured",
        )
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, expected_secret):
        raise HTTPException(status_code=401, detail="Unauthorized internal broadcast")
    evt = await live_stream_manager.broadcast(payload.event_type, payload.data)
    return {"status": "broadcasted", "event_id": evt.id}


@router.get("/{fixture_id}", response_model=Fixture)
async def get_fixture(fixture_id: str):
    """Retrieve match details for a specific fixture."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return fixture


@router.get("/{fixture_id}/match-center", response_model=MatchCenterResponse)
async def get_fixture_match_center(fixture_id: str):
    """Retrieve complete SofaScore-grade live match center bundle."""
    match_center = await provider.get_match_center(fixture_id)
    if not match_center:
        raise HTTPException(status_code=404, detail=f"Match center for fixture {fixture_id} not found")
    return match_center


@router.get("/{fixture_id}/events", response_model=List[MatchEvent])
async def get_fixture_events(fixture_id: str):
    """Retrieve chronological match event timeline."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return await provider.get_match_events(fixture_id)


@router.get("/{fixture_id}/statistics", response_model=InPlayMatchStatistics)
async def get_fixture_statistics(fixture_id: str):
    """Retrieve in-play comparative statistics."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return await provider.get_match_statistics(fixture_id)


@router.get("/{fixture_id}/lineups", response_model=MatchLineupsResponse)
async def get_fixture_lineups(fixture_id: str):
    """Retrieve 2D tactical pitch lineups with player ratings."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return await provider.get_match_lineups(fixture_id)


@router.get("/{fixture_id}/momentum", response_model=List[AttackMomentumPoint])
async def get_fixture_momentum(fixture_id: str):
    """Retrieve minute-by-minute attack momentum flow."""
    fixture = await provider.get_fixture_details(fixture_id)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")
    return await provider.get_match_momentum(fixture_id)
