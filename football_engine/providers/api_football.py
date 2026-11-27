"""API-Football (API-Sports) production adapter conforming to FootballDataProvider protocol."""

from __future__ import annotations
import asyncio
from datetime import date, datetime, timezone
import logging
import random
import time
from typing import Any, Dict, List, Optional
import httpx

from football_engine.contracts.models import (
    Fixture,
    FixtureResult,
    FixtureStatus,
    League,
    Team,
)
from football_engine.contracts.provider import FootballDataProvider

logger = logging.getLogger(__name__)


class ProviderAPIError(Exception):
    """Raised when an API-Football request fails permanently."""
    pass


class ProviderRateLimitError(ProviderAPIError):
    """Raised when rate limits are exhausted after retries."""
    pass


class TokenBucketRateLimiter:
    """
    Token-bucket rate limiter ensuring requests stay within allowed capacity.
    Refills at `rate_per_sec` tokens per second up to `capacity`.
    """

    def __init__(self, rate_per_sec: float = 10.0, capacity: float = 10.0):
        if rate_per_sec <= 0 or capacity <= 0:
            raise ValueError("rate_per_sec and capacity must be positive")
        self.rate = float(rate_per_sec)
        self.capacity = float(capacity)
        self.tokens = float(capacity)
        self.last_update = time.monotonic()
        self._lock: Optional[asyncio.Lock] = None

    def _get_lock(self) -> asyncio.Lock:
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    async def acquire(self, tokens: float = 1.0) -> None:
        if tokens > self.capacity:
            raise ValueError(f"Requested tokens ({tokens}) exceeds bucket capacity ({self.capacity})")
        async with self._get_lock():
            now = time.monotonic()
            elapsed = now - self.last_update
            self.last_update = now
            self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)

            if self.tokens < tokens:
                wait_time = (tokens - self.tokens) / self.rate
                await asyncio.sleep(wait_time)
                now_after = time.monotonic()
                elapsed_after = now_after - self.last_update
                self.last_update = now_after
                self.tokens = min(self.capacity, self.tokens + elapsed_after * self.rate) - tokens
            else:
                self.tokens -= tokens


class APIFootballProvider(FootballDataProvider):
    """
    Real provider adapter for API-Football (v3.football.api-sports.io).
    Includes token-bucket rate limiting, exponential backoff with jitter,
    and mockable HTTP transport for zero-dependency testing.
    """

    BASE_URL = "https://v3.football.api-sports.io"

    # Status short code mapping
    STATUS_MAP = {
        "TBD": FixtureStatus.SCHEDULED,
        "NS": FixtureStatus.SCHEDULED,
        "1H": FixtureStatus.LIVE,
        "HT": FixtureStatus.HALFTIME,
        "2H": FixtureStatus.LIVE,
        "ET": FixtureStatus.LIVE,
        "BT": FixtureStatus.LIVE,
        "P": FixtureStatus.LIVE,
        "SUSP": FixtureStatus.LIVE,
        "INT": FixtureStatus.LIVE,
        "FT": FixtureStatus.FINISHED,
        "AET": FixtureStatus.FINISHED,
        "PEN": FixtureStatus.FINISHED,
        "PST": FixtureStatus.POSTPONED,
        "CANC": FixtureStatus.CANCELLED,
        "ABD": FixtureStatus.ABANDONED,
        "AWD": FixtureStatus.ABANDONED,
        "WO": FixtureStatus.ABANDONED,
    }

    def __init__(
        self,
        api_key: str = "mock_or_unset_key",
        base_url: str = BASE_URL,
        client: Optional[httpx.AsyncClient] = None,
        rate_limiter: Optional[TokenBucketRateLimiter] = None,
        max_retries: int = 3,
        backoff_base_delay: float = 0.5,
        timeout: float = 10.0,
    ):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self._external_client = client is not None
        self.client = client or httpx.AsyncClient(timeout=timeout)
        self.rate_limiter = rate_limiter or TokenBucketRateLimiter(rate_per_sec=10.0, capacity=10.0)
        self.max_retries = max_retries
        self.backoff_base_delay = backoff_base_delay

    async def close(self) -> None:
        """Close internal HTTP client if owned."""
        if not self._external_client and not self.client.is_closed:
            await self.client.aclose()

    async def __aenter__(self) -> APIFootballProvider:
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        await self.close()

    async def _request(self, endpoint: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Executes HTTP request with rate-limiting and exponential backoff retry.
        """
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        headers = {
            "x-apisports-key": self.api_key,
            "Accept": "application/json",
        }

        for attempt in range(self.max_retries + 1):
            await self.rate_limiter.acquire()
            try:
                response = await self.client.get(url, params=params, headers=headers)
                
                # Check for rate limiting
                if response.status_code == 429:
                    if attempt >= self.max_retries:
                        raise ProviderRateLimitError(f"API-Football rate limit exceeded (HTTP 429): {response.text}")
                    retry_after = float(response.headers.get("Retry-After", self.backoff_base_delay * (2 ** attempt)))
                    jitter = random.uniform(0.01, 0.1)
                    await asyncio.sleep(retry_after + jitter)
                    continue

                # Server error retry
                if response.status_code >= 500:
                    if attempt >= self.max_retries:
                        raise ProviderAPIError(f"API-Football server error {response.status_code}: {response.text}")
                    backoff = (self.backoff_base_delay * (2 ** attempt)) + random.uniform(0.01, 0.1)
                    await asyncio.sleep(backoff)
                    continue

                response.raise_for_status()
                data = response.json()

                # API-Football returns errors inside 200 payload sometimes
                errors = data.get("errors")
                if errors:
                    if isinstance(errors, dict):
                        if "rateLimit" in errors:
                            if attempt >= self.max_retries:
                                raise ProviderRateLimitError(f"API-Football quota error: {errors['rateLimit']}")
                            await asyncio.sleep((self.backoff_base_delay * (2 ** attempt)) + 0.1)
                            continue
                        elif "requests" in errors:
                            raise ProviderRateLimitError(f"API-Football daily quota error: {errors['requests']}")
                        elif len(errors) > 0:
                            raise ProviderAPIError(f"API-Football returned errors: {errors}")
                    elif isinstance(errors, list) and len(errors) > 0:
                        raise ProviderAPIError(f"API-Football returned errors: {errors}")
                    elif isinstance(errors, str) and errors:
                        raise ProviderAPIError(f"API-Football returned error: {errors}")

                return data

            except httpx.TransportError as exc:
                if attempt >= self.max_retries:
                    raise ProviderAPIError(f"Network transport error calling {url}: {exc}") from exc
                backoff = (self.backoff_base_delay * (2 ** attempt)) + random.uniform(0.01, 0.1)
                await asyncio.sleep(backoff)

        raise ProviderAPIError(f"Exhausted {self.max_retries} retries calling API-Football.")

    def _parse_fixture_item(self, item: Dict[str, Any]) -> Fixture:
        """Parses API-Football fixture payload into canonical Fixture domain model."""
        fix = item.get("fixture") or {}
        league_info = item.get("league") or {}
        teams_info = item.get("teams") or {}
        goals_info = item.get("goals") or {}
        score_info = item.get("score") or {}

        status_info = fix.get("status") or {}
        status_short = status_info.get("short", "NS")
        status = self.STATUS_MAP.get(status_short, FixtureStatus.SCHEDULED)

        # Datetime parsing with UTC guarantee
        raw_date = fix.get("date")
        if raw_date:
            kickoff = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
        else:
            kickoff = datetime.now(timezone.utc)

        venue_info = fix.get("venue") or {}
        venue_name = venue_info.get("name")

        home_info = teams_info.get("home") or {}
        away_info = teams_info.get("away") or {}

        home_team = Team(
            id=str(home_info.get("id", "0")),
            name=home_info.get("name", "Unknown Home"),
            short_name=home_info.get("code") or (home_info.get("name") or "HOM")[:3].upper(),
            country=league_info.get("country", ""),
            logo_url=home_info.get("logo"),
        )
        away_team = Team(
            id=str(away_info.get("id", "0")),
            name=away_info.get("name", "Unknown Away"),
            short_name=away_info.get("code") or (away_info.get("name") or "AWY")[:3].upper(),
            country=league_info.get("country", ""),
            logo_url=away_info.get("logo"),
        )

        league = League(
            id=str(league_info.get("id", "0")),
            name=league_info.get("name", "Unknown League"),
            country=league_info.get("country", ""),
            season=int(league_info.get("season", 2026)),
            tier=1,
        )

        # Parse settled result if goals are available and match is finished/live
        result: Optional[FixtureResult] = None
        current_home_goals = goals_info.get("home")
        current_away_goals = goals_info.get("away")

        if current_home_goals is not None and current_away_goals is not None:
            halftime_info = score_info.get("halftime") or {}
            ht_home = halftime_info.get("home")
            ht_away = halftime_info.get("away")
            result = FixtureResult(
                home_goals=int(current_home_goals),
                away_goals=int(current_away_goals),
                half_time_home=int(ht_home) if ht_home is not None else None,
                half_time_away=int(ht_away) if ht_away is not None else None,
            )

        return Fixture(
            id=f"apifootball-{fix.get('id', 'unknown')}",
            league=league,
            home_team=home_team,
            away_team=away_team,
            kickoff_time=kickoff,
            status=status,
            venue=venue_name,
            result=result,
            live_minute=status_info.get("elapsed"),
            current_home_goals=current_home_goals,
            current_away_goals=current_away_goals,
        )

    async def get_fixtures(self, target_date: date, league_id: Optional[str] = None) -> List[Fixture]:
        """Fetch fixtures scheduled for a specific date."""
        params: Dict[str, Any] = {"date": target_date.isoformat()}
        if league_id:
            params["league"] = league_id

        data = await self._request("fixtures", params=params)
        response_list = data.get("response", [])
        return [self._parse_fixture_item(item) for item in response_list]

    async def get_live_matches(self) -> List[Fixture]:
        """Fetch all currently active in-play fixtures."""
        data = await self._request("fixtures", params={"live": "all"})
        response_list = data.get("response", [])
        return [self._parse_fixture_item(item) for item in response_list]

    async def get_fixture_details(self, fixture_id: str) -> Optional[Fixture]:
        """Fetch match details for a specific fixture ID."""
        clean_id = fixture_id.removeprefix("apifootball-")
        data = await self._request("fixtures", params={"id": clean_id})
        response_list = data.get("response", [])
        if not response_list:
            return None
        return self._parse_fixture_item(response_list[0])

    async def get_team_profile(self, team_id: str) -> Optional[Team]:
        """Fetch team profile and venue information."""
        clean_id = team_id.removeprefix("apifootball-team-")
        data = await self._request("teams", params={"id": clean_id})
        response_list = data.get("response", [])
        if not response_list:
            return None

        item = response_list[0]
        team_data = item.get("team") or {}
        venue_data = item.get("venue") or {}

        return Team(
            id=str(team_data.get("id", clean_id)),
            name=team_data.get("name", "Unknown"),
            short_name=team_data.get("code") or (team_data.get("name") or "UNK")[:3].upper(),
            country=team_data.get("country", ""),
            founded_year=team_data.get("founded"),
            venue_name=venue_data.get("name"),
            logo_url=team_data.get("logo"),
        )
