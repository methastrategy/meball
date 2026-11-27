"""Provider interfaces and abstract contracts for data ingestion."""

from __future__ import annotations
from datetime import date
from typing import List, Optional, Protocol, runtime_checkable
from football_engine.contracts.models import Fixture, FixtureResult, Team


@runtime_checkable
class FootballDataProvider(Protocol):
    """Protocol defining required data provider integration methods."""

    async def get_fixtures(self, target_date: date, league_id: Optional[str] = None) -> List[Fixture]:
        """Fetch fixtures scheduled for a specific date."""
        ...

    async def get_live_matches(self) -> List[Fixture]:
        """Fetch all currently active/in-play fixtures."""
        ...

    async def get_fixture_details(self, fixture_id: str) -> Optional[Fixture]:
        """Fetch detailed match facts, lineups, and match stats."""
        ...

    async def get_team_profile(self, team_id: str) -> Optional[Team]:
        """Fetch team profile and metadata."""
        ...
