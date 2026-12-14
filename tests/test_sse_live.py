"""Integration tests for Server-Sent Events (SSE) live streaming endpoint."""

import asyncio
import json
import pytest
import httpx
from apps.api.main import app
from apps.api.services.live_stream import live_stream_manager


@pytest.mark.asyncio
async def test_sse_initial_snapshot():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # Request 1 event: initial snapshot
        response = await client.get("/api/v1/fixtures/live/stream?max_events=1")
        assert response.status_code == 200
        assert "text/event-stream" in response.headers["content-type"]

        content = response.text
        assert "id: 0" in content
        assert "event: snapshot" in content
        assert "fix-ucl-001" in content


@pytest.mark.asyncio
async def test_sse_broadcast_event_reception():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        async def delayed_broadcast():
            await asyncio.sleep(0.05)
            await live_stream_manager.broadcast(
                "goal_scored",
                {"fixture_id": "fix-ucl-001", "minute": 75, "score": "2-1"},
            )

        task = asyncio.create_task(delayed_broadcast())
        response = await client.get("/api/v1/fixtures/live/stream?max_events=2")
        await task

        assert response.status_code == 200
        content = response.text
        assert "event: snapshot" in content
        assert "event: goal_scored" in content
        assert "fix-ucl-001" in content
        assert "2-1" in content


@pytest.mark.asyncio
async def test_sse_heartbeat_ping():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # Request 2 events: snapshot + heartbeat ping with 0.1s heartbeat interval
        response = await client.get("/api/v1/fixtures/live/stream?heartbeat_seconds=0.1&max_events=2")
        assert response.status_code == 200
        content = response.text
        assert "event: snapshot" in content
        assert "event: ping" in content
        assert "timestamp" in content


@pytest.mark.asyncio
async def test_sse_reconnect_and_event_replay():
    # Broadcast two test events
    evt1 = await live_stream_manager.broadcast("card", {"player": "Saka", "type": "yellow"})
    evt2 = await live_stream_manager.broadcast("var_check", {"decision": "goal_awarded"})

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # Reconnect with Last-Event-ID header set to evt1.id - only evt2 should be replayed
        headers = {"Last-Event-ID": str(evt1.id)}
        response = await client.get("/api/v1/fixtures/live/stream?max_events=1", headers=headers)
        assert response.status_code == 200

        content = response.text
        assert f"id: {evt2.id}" in content
        assert "event: var_check" in content
        assert "goal_awarded" in content
        # Ensure snapshot was NOT sent
        assert "event: snapshot" not in content


@pytest.mark.asyncio
async def test_sse_reconnect_via_query_param():
    evt = await live_stream_manager.broadcast("substitution", {"team": "Arsenal", "in": "Trossard"})

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(f"/api/v1/fixtures/live/stream?last_event_id={evt.id - 1}&max_events=1")
        assert response.status_code == 200

        content = response.text
        assert f"id: {evt.id}" in content
        assert "event: substitution" in content
        assert "Trossard" in content


@pytest.mark.asyncio
async def test_sse_post_broadcast_endpoint(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "test-internal-secret")
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post(
            "/api/v1/fixtures/live/broadcast",
            headers={"X-Internal-Secret": "test-internal-secret"},
            json={"event_type": "injury_time", "data": {"minutes_added": 5}},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "broadcasted"
        assert "event_id" in data


@pytest.mark.asyncio
async def test_sse_broadcast_fails_closed_when_secret_unset(monkeypatch):
    monkeypatch.delenv("INTERNAL_API_SECRET", raising=False)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post(
            "/api/v1/fixtures/live/broadcast",
            json={"event_type": "injury_time", "data": {"minutes_added": 5}},
        )
        assert res.status_code == 503


@pytest.mark.asyncio
async def test_sse_broadcast_auth_protection(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_SECRET", "super-secret-token-123")
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Unauthorized request without header should return 401
        res_unauth = await client.post(
            "/api/v1/fixtures/live/broadcast",
            json={"event_type": "goal_scored", "data": {"team": "Hacker"}},
        )
        assert res_unauth.status_code == 401

        # 2. Unauthorized request with wrong header should return 401
        res_wrong = await client.post(
            "/api/v1/fixtures/live/broadcast",
            headers={"X-Internal-Secret": "wrong-token"},
            json={"event_type": "goal_scored", "data": {"team": "Hacker"}},
        )
        assert res_wrong.status_code == 401

        # 3. Authorized request with correct header should succeed
        res_auth = await client.post(
            "/api/v1/fixtures/live/broadcast",
            headers={"X-Internal-Secret": "super-secret-token-123"},
            json={"event_type": "goal_scored", "data": {"team": "Arsenal"}},
        )
        assert res_auth.status_code == 200
        assert res_auth.json()["status"] == "broadcasted"


@pytest.mark.asyncio
async def test_sse_reconnect_stale_event_id_emits_snapshot():
    # If client sends a Last-Event-ID higher than current server event ID (server restart simulation)
    # The server must emit a fresh snapshot rather than leaving client stranded
    stale_id = live_stream_manager.current_event_id + 9999
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        headers = {"Last-Event-ID": str(stale_id)}
        response = await client.get("/api/v1/fixtures/live/stream?max_events=1", headers=headers)
        assert response.status_code == 200
        content = response.text
        assert "event: snapshot" in content
        assert "fix-ucl-001" in content


@pytest.mark.asyncio
async def test_sse_deduplication_during_connection():
    # Verify events broadcast during stream connection setup are not duplicated
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        async def broadcast_soon():
            await asyncio.sleep(0.01)
            await live_stream_manager.broadcast("test_event", {"val": 42})

        task = asyncio.create_task(broadcast_soon())
        response = await client.get("/api/v1/fixtures/live/stream?max_events=2")
        await task

        assert response.status_code == 200
        # Count occurrences of the broadcasted event
        lines = response.text.split("\n")
        event_lines = [l for l in lines if l == "event: test_event"]
        assert len(event_lines) == 1
