"""Unit and integration tests for APIFootballProvider adapter."""

import asyncio
from datetime import date, datetime, timezone
import json
import pytest
import httpx

from football_engine.contracts.models import FixtureStatus
from football_engine.contracts.provider import FootballDataProvider
from football_engine.providers.api_football import (
    APIFootballProvider,
    TokenBucketRateLimiter,
    ProviderAPIError,
    ProviderRateLimitError,
)


@pytest.fixture
def mock_fixture_payload():
    return {
        "get": "fixtures",
        "parameters": {"date": "2026-11-28"},
        "errors": [],
        "results": 1,
        "response": [
            {
                "fixture": {
                    "id": 1001,
                    "referee": "M. Oliver",
                    "timezone": "UTC",
                    "date": "2026-11-28T17:30:00+00:00",
                    "timestamp": 1795887000,
                    "venue": {"id": 494, "name": "Emirates Stadium", "city": "London"},
                    "status": {"long": "Match Finished", "short": "FT", "elapsed": 90},
                },
                "league": {
                    "id": 39,
                    "name": "Premier League",
                    "country": "England",
                    "season": 2026,
                    "round": "Regular Season - 13",
                },
                "teams": {
                    "home": {"id": 42, "name": "Arsenal", "code": "ARS", "logo": "https://img/ars.png"},
                    "away": {"id": 49, "name": "Chelsea", "code": "CHE", "logo": "https://img/che.png"},
                },
                "goals": {"home": 2, "away": 1},
                "score": {
                    "halftime": {"home": 1, "away": 0},
                    "fulltime": {"home": 2, "away": 1},
                },
            }
        ],
    }


@pytest.fixture
def mock_team_payload():
    return {
        "get": "teams",
        "parameters": {"id": "42"},
        "errors": [],
        "results": 1,
        "response": [
            {
                "team": {
                    "id": 42,
                    "name": "Arsenal",
                    "code": "ARS",
                    "country": "England",
                    "founded": 1886,
                    "logo": "https://img/ars.png",
                },
                "venue": {
                    "id": 494,
                    "name": "Emirates Stadium",
                    "city": "London",
                    "capacity": 60704,
                },
            }
        ],
    }


def test_provider_protocol_conformance():
    provider = APIFootballProvider(api_key="test_key")
    assert isinstance(provider, FootballDataProvider)


@pytest.mark.asyncio
async def test_token_bucket_rate_limiter():
    limiter = TokenBucketRateLimiter(rate_per_sec=50.0, capacity=2.0)
    # First 2 acquires are immediate
    await limiter.acquire(1.0)
    await limiter.acquire(1.0)
    assert limiter.tokens < 1.0

    # Acquiring more than bucket capacity raises ValueError
    with pytest.raises(ValueError, match="exceeds bucket capacity"):
        await limiter.acquire(5.0)

    # Invalid params raise
    with pytest.raises(ValueError):
        TokenBucketRateLimiter(rate_per_sec=-1.0)
    with pytest.raises(ValueError):
        TokenBucketRateLimiter(rate_per_sec=10.0, capacity=0.0)


@pytest.mark.asyncio
async def test_get_fixtures_success(mock_fixture_payload):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("x-apisports-key") == "secret_test_key"
        assert "date=2026-11-28" in str(request.url)
        return httpx.Response(200, json=mock_fixture_payload)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(
            api_key="secret_test_key",
            client=client,
            rate_limiter=TokenBucketRateLimiter(rate_per_sec=100.0, capacity=10.0),
        )
        fixtures = await provider.get_fixtures(target_date=date(2026, 11, 28))

    assert len(fixtures) == 1
    fix = fixtures[0]
    assert fix.id == "apifootball-1001"
    assert fix.league.name == "Premier League"
    assert fix.home_team.name == "Arsenal"
    assert fix.away_team.name == "Chelsea"
    assert fix.status == FixtureStatus.FINISHED
    assert fix.result is not None
    assert fix.result.home_goals == 2
    assert fix.result.away_goals == 1
    assert fix.result.half_time_home == 1
    assert fix.result.half_time_away == 0
    assert fix.venue == "Emirates Stadium"


@pytest.mark.asyncio
async def test_get_live_matches_success():
    live_payload = {
        "get": "fixtures",
        "parameters": {"live": "all"},
        "errors": [],
        "results": 1,
        "response": [
            {
                "fixture": {
                    "id": 2002,
                    "date": "2026-11-28T20:00:00+00:00",
                    "status": {"long": "Second Half", "short": "2H", "elapsed": 67},
                },
                "league": {"id": 39, "name": "Premier League", "country": "England", "season": 2026},
                "teams": {
                    "home": {"id": 50, "name": "Man City", "code": "MCI"},
                    "away": {"id": 40, "name": "Liverpool", "code": "LIV"},
                },
                "goals": {"home": 1, "away": 1},
                "score": {"halftime": {"home": 0, "away": 1}},
            }
        ],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        assert "live=all" in str(request.url)
        return httpx.Response(200, json=live_payload)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="key", client=client)
        live_matches = await provider.get_live_matches()

    assert len(live_matches) == 1
    live = live_matches[0]
    assert live.id == "apifootball-2002"
    assert live.status == FixtureStatus.LIVE
    assert live.live_minute == 67
    assert live.current_home_goals == 1
    assert live.current_away_goals == 1


@pytest.mark.asyncio
async def test_get_team_profile_success(mock_team_payload):
    def handler(request: httpx.Request) -> httpx.Response:
        assert "id=42" in str(request.url)
        return httpx.Response(200, json=mock_team_payload)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="key", client=client)
        team = await provider.get_team_profile("42")

    assert team is not None
    assert team.id == "42"
    assert team.name == "Arsenal"
    assert team.short_name == "ARS"
    assert team.founded_year == 1886
    assert team.venue_name == "Emirates Stadium"


@pytest.mark.asyncio
async def test_retry_on_server_error_and_succeed(mock_fixture_payload):
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(502, text="Bad Gateway")
        return httpx.Response(200, json=mock_fixture_payload)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(
            api_key="key",
            client=client,
            max_retries=2,
            backoff_base_delay=0.01,
        )
        fixtures = await provider.get_fixtures(target_date=date(2026, 11, 28))

    assert calls == 2
    assert len(fixtures) == 1


@pytest.mark.asyncio
async def test_retry_exhaustion_on_429():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, headers={"Retry-After": "0.01"}, text="Too Many Requests")

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(
            api_key="key",
            client=client,
            max_retries=1,
            backoff_base_delay=0.01,
        )
        with pytest.raises(ProviderRateLimitError):
            await provider.get_fixtures(target_date=date(2026, 11, 28))


@pytest.mark.asyncio
async def test_error_in_response_payload():
    payload_with_errors = {
        "get": "fixtures",
        "parameters": {},
        "errors": ["The apiKey is invalid"],
        "results": 0,
        "response": [],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with_errors)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="bad_key", client=client)
        with pytest.raises(ProviderAPIError, match="The apiKey is invalid"):
            await provider.get_fixtures(target_date=date(2026, 11, 28))


@pytest.mark.asyncio
async def test_error_dict_token_unauthorized():
    payload_with_dict_error = {
        "get": "fixtures",
        "parameters": {},
        "errors": {"token": "Invalid API key or token missing"},
        "results": 0,
        "response": [],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with_dict_error)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="bad_key", client=client)
        with pytest.raises(ProviderAPIError, match="Invalid API key or token missing"):
            await provider.get_fixtures(target_date=date(2026, 11, 28))


@pytest.mark.asyncio
async def test_error_dict_requests_daily_quota():
    payload_with_quota_error = {
        "get": "fixtures",
        "parameters": {},
        "errors": {"requests": "You have reached the request limit for the day"},
        "results": 0,
        "response": [],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_with_quota_error)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="key", client=client)
        with pytest.raises(ProviderRateLimitError, match="daily quota"):
            await provider.get_fixtures(target_date=date(2026, 11, 28))


@pytest.mark.asyncio
async def test_fixture_with_null_halftime_and_venue():
    payload_null_fields = {
        "get": "fixtures",
        "parameters": {},
        "errors": [],
        "results": 1,
        "response": [
            {
                "fixture": {
                    "id": 9999,
                    "date": "2026-11-28T19:00:00+00:00",
                    "venue": None,
                    "status": {"short": "FT", "elapsed": 90},
                },
                "league": {"id": 10, "name": "Cup", "country": "Spain", "season": 2026},
                "teams": {
                    "home": {"id": 1, "name": "Team A", "logo": None},
                    "away": {"id": 2, "name": "Team B", "logo": None},
                },
                "goals": {"home": 1, "away": 0},
                "score": {
                    "halftime": None,
                    "fulltime": {"home": 1, "away": 0},
                },
            }
        ],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload_null_fields)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = APIFootballProvider(api_key="key", client=client)
        fixtures = await provider.get_fixtures(target_date=date(2026, 11, 28))

    assert len(fixtures) == 1
    fix = fixtures[0]
    assert fix.id == "apifootball-9999"
    assert fix.venue is None
    assert fix.result is not None
    assert fix.result.home_goals == 1
    assert fix.result.half_time_home is None
