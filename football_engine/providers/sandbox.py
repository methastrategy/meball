"""Deterministic sandbox provider implementing FootballDataProvider for testing & local development."""

from __future__ import annotations
from datetime import date, datetime, timezone
from typing import Dict, List, Optional
from football_engine.contracts.models import (
    Fixture,
    FixtureResult,
    FixtureStatus,
    League,
    Team,
)
from football_engine.contracts.provider import FootballDataProvider


class SandboxFootballProvider(FootballDataProvider):
    """
    Deterministic mock provider providing Premier League & Champions League matches.
    """

    def __init__(self):
        self._leagues = {
            "PL": League(id="PL", name="Premier League", country="England", season=2026, tier=1),
            "UCL": League(id="UCL", name="UEFA Champions League", country="Europe", season=2026, tier=1),
        }
        self._teams = {
            "ARS": Team(id="ARS", name="Arsenal FC", short_name="Arsenal", country="England", venue_name="Emirates Stadium"),
            "MCI": Team(id="MCI", name="Manchester City", short_name="Man City", country="England", venue_name="Etihad Stadium"),
            "LIV": Team(id="LIV", name="Liverpool FC", short_name="Liverpool", country="England", venue_name="Anfield"),
            "CHE": Team(id="CHE", name="Chelsea FC", short_name="Chelsea", country="England", venue_name="Stamford Bridge"),
            "RMA": Team(id="RMA", name="Real Madrid", short_name="Real Madrid", country="Spain", venue_name="Santiago Bernabéu"),
            "BAY": Team(id="BAY", name="FC Bayern München", short_name="Bayern", country="Germany", venue_name="Allianz Arena"),
        }
        self._fixtures: List[Fixture] = [
            Fixture(
                id="fix-pl-001",
                league=self._leagues["PL"],
                home_team=self._teams["ARS"],
                away_team=self._teams["CHE"],
                kickoff_time=datetime(2026, 11, 28, 17, 30, tzinfo=timezone.utc),
                status=FixtureStatus.SCHEDULED,
                venue="Emirates Stadium",
            ),
            Fixture(
                id="fix-pl-002",
                league=self._leagues["PL"],
                home_team=self._teams["LIV"],
                away_team=self._teams["MCI"],
                kickoff_time=datetime(2026, 11, 28, 20, 0, tzinfo=timezone.utc),
                status=FixtureStatus.SCHEDULED,
                venue="Anfield",
            ),
            Fixture(
                id="fix-ucl-001",
                league=self._leagues["UCL"],
                home_team=self._teams["RMA"],
                away_team=self._teams["BAY"],
                kickoff_time=datetime(2026, 11, 27, 20, 0, tzinfo=timezone.utc),
                status=FixtureStatus.LIVE,
                venue="Santiago Bernabéu",
                live_minute=62,
                current_home_goals=1,
                current_away_goals=1,
            ),
        ]

    async def get_fixtures(self, target_date: date, league_id: Optional[str] = None) -> List[Fixture]:
        matches = [
            f for f in self._fixtures
            if f.kickoff_time.date() == target_date
        ]
        if league_id:
            matches = [m for m in matches if m.league.id == league_id]
        return matches

    async def get_live_matches(self) -> List[Fixture]:
        return [f for f in self._fixtures if f.status == FixtureStatus.LIVE]

    async def get_fixture_details(self, fixture_id: str) -> Optional[Fixture]:
        for f in self._fixtures:
            if f.id == fixture_id:
                return f
        return None

    async def get_team_profile(self, team_id: str) -> Optional[Team]:
        return self._teams.get(team_id)
