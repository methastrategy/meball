"""Deterministic sandbox provider implementing FootballDataProvider for testing & local development."""

from __future__ import annotations
from datetime import date, datetime, timezone
from typing import Dict, List, Optional
from football_engine.contracts.models import (
    AttackMomentumPoint,
    Fixture,
    FixtureResult,
    FixtureStatus,
    InPlayMatchStatistics,
    League,
    LiveStandingsRow,
    MatchCenterResponse,
    MatchEvent,
    MatchEventType,
    MatchLineupsResponse,
    MatchScoreState,
    PlayerPitchPosition,
    Team,
    TeamLineupPitch,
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

    async def get_match_events(self, fixture_id: str) -> List[MatchEvent]:
        """Chronological match events feed with goals, cards, and substitutions."""
        if fixture_id in ("fix-ucl-001", "fix-pl-001"):
            return [
                MatchEvent(
                    id="evt-01",
                    minute=23,
                    team="home",
                    event_type=MatchEventType.GOAL,
                    player_name="Vinicius Junior" if fixture_id == "fix-ucl-001" else "Bukayo Saka",
                    assist_player_name="Jude Bellingham" if fixture_id == "fix-ucl-001" else "Martin Odegaard",
                    detail="Normal Goal",
                ),
                MatchEvent(
                    id="evt-02",
                    minute=38,
                    team="away",
                    event_type=MatchEventType.YELLOW_CARD,
                    player_name="Joshua Kimmich" if fixture_id == "fix-ucl-001" else "Moises Caicedo",
                    detail="Tactical Foul",
                ),
                MatchEvent(
                    id="evt-03",
                    minute=54,
                    team="away",
                    event_type=MatchEventType.GOAL,
                    player_name="Harry Kane" if fixture_id == "fix-ucl-001" else "Cole Palmer",
                    assist_player_name="Jamal Musiala" if fixture_id == "fix-ucl-001" else "Enzo Fernandez",
                    detail="Penalty Goal",
                ),
                MatchEvent(
                    id="evt-04",
                    minute=60,
                    team="home",
                    event_type=MatchEventType.SUBSTITUTION,
                    player_name="Luka Modric" if fixture_id == "fix-ucl-001" else "Leandro Trossard",
                    sub_in_player_name="Luka Modric" if fixture_id == "fix-ucl-001" else "Leandro Trossard",
                    detail="Tactical Substitution",
                ),
            ]
        return []

    async def get_match_statistics(self, fixture_id: str) -> InPlayMatchStatistics:
        """In-play comparative statistics."""
        return InPlayMatchStatistics(
            possession_home=54,
            possession_away=46,
            shots_home=12,
            shots_away=9,
            shots_on_target_home=5,
            shots_on_target_away=4,
            expected_goals_home=1.65,
            expected_goals_away=1.12,
            big_chances_home=3,
            big_chances_away=2,
            corners_home=6,
            corners_away=4,
            fouls_home=9,
            fouls_away=11,
            yellow_cards_home=1,
            yellow_cards_away=2,
            red_cards_home=0,
            red_cards_away=0,
            goalkeeper_saves_home=3,
            goalkeeper_saves_away=4,
            passes_home=450,
            passes_away=380,
            pass_accuracy_home=86.2,
            pass_accuracy_away=82.8,
        )

    async def get_match_lineups(self, fixture_id: str) -> MatchLineupsResponse:
        """2D Tactical pitch lineups and player positions."""
        starters_home = [
            PlayerPitchPosition(id="p-h1", name="Courtois", number=1, position="GK", grid_x=50.0, grid_y=8.0, rating=7.2, is_captain=False),
            PlayerPitchPosition(id="p-h2", name="Carvajal", number=2, position="DF", grid_x=18.0, grid_y=28.0, rating=6.9, is_captain=False),
            PlayerPitchPosition(id="p-h3", name="Militao", number=3, position="DF", grid_x=38.0, grid_y=25.0, rating=7.4, is_captain=False),
            PlayerPitchPosition(id="p-h4", name="Rudiger", number=22, position="DF", grid_x=62.0, grid_y=25.0, rating=7.6, is_captain=False),
            PlayerPitchPosition(id="p-h5", name="Mendy", number=23, position="DF", grid_x=82.0, grid_y=28.0, rating=6.8, is_captain=False),
            PlayerPitchPosition(id="p-h6", name="Valverde", number=15, position="MF", grid_x=25.0, grid_y=52.0, rating=7.8, is_captain=False),
            PlayerPitchPosition(id="p-h7", name="Tchouameni", number=14, position="MF", grid_x=50.0, grid_y=48.0, rating=7.3, is_captain=False),
            PlayerPitchPosition(id="p-h8", name="Bellingham", number=5, position="MF", grid_x=75.0, grid_y=55.0, rating=8.3, is_captain=False),
            PlayerPitchPosition(id="p-h9", name="Rodrygo", number=11, position="FW", grid_x=20.0, grid_y=80.0, rating=7.1, is_captain=False),
            PlayerPitchPosition(id="p-h10", name="Mbappe", number=9, position="FW", grid_x=50.0, grid_y=85.0, rating=7.5, is_captain=False),
            PlayerPitchPosition(id="p-h11", name="Vinicius Jr", number=7, position="FW", grid_x=80.0, grid_y=82.0, rating=8.5, is_captain=False, goals=1),
        ]
        starters_away = [
            PlayerPitchPosition(id="p-a1", name="Neuer", number=1, position="GK", grid_x=50.0, grid_y=92.0, rating=6.8, is_captain=True),
            PlayerPitchPosition(id="p-a2", name="Kimmich", number=6, position="DF", grid_x=18.0, grid_y=72.0, rating=7.0, is_captain=False, yellow_cards=1),
            PlayerPitchPosition(id="p-a3", name="Upamecano", number=2, position="DF", grid_x=38.0, grid_y=75.0, rating=6.5, is_captain=False),
            PlayerPitchPosition(id="p-a4", name="Kim Min-jae", number=3, position="DF", grid_x=62.0, grid_y=75.0, rating=6.7, is_captain=False),
            PlayerPitchPosition(id="p-a5", name="Davies", number=19, position="DF", grid_x=82.0, grid_y=72.0, rating=7.3, is_captain=False),
            PlayerPitchPosition(id="p-a6", name="Pavlovic", number=45, position="MF", grid_x=35.0, grid_y=48.0, rating=7.1, is_captain=False),
            PlayerPitchPosition(id="p-a7", name="Goretzka", number=8, position="MF", grid_x=65.0, grid_y=48.0, rating=6.9, is_captain=False),
            PlayerPitchPosition(id="p-a8", name="Olise", number=17, position="FW", grid_x=20.0, grid_y=25.0, rating=7.7, is_captain=False),
            PlayerPitchPosition(id="p-a9", name="Musiala", number=42, position="MF", grid_x=50.0, grid_y=35.0, rating=8.0, is_captain=False),
            PlayerPitchPosition(id="p-a10", name="Gnabry", number=7, position="FW", grid_x=80.0, grid_y=25.0, rating=7.0, is_captain=False),
            PlayerPitchPosition(id="p-a11", name="Kane", number=9, position="FW", grid_x=50.0, grid_y=18.0, rating=7.9, is_captain=False, goals=1),
        ]
        return MatchLineupsResponse(
            fixture_id=fixture_id,
            home=TeamLineupPitch(
                formation="4-3-3",
                coach="Carlo Ancelotti",
                starters=starters_home,
                substitutes=[],
                missing_players=[],
            ),
            away=TeamLineupPitch(
                formation="4-2-3-1",
                coach="Vincent Kompany",
                starters=starters_away,
                substitutes=[],
                missing_players=[],
            ),
        )

    async def get_match_momentum(self, fixture_id: str) -> List[AttackMomentumPoint]:
        """Minute-by-minute attack momentum curve."""
        return [
            AttackMomentumPoint(minute=10, value=25.0),
            AttackMomentumPoint(minute=23, value=65.0),
            AttackMomentumPoint(minute=35, value=12.0),
            AttackMomentumPoint(minute=45, value=-20.0),
            AttackMomentumPoint(minute=54, value=-55.0),
            AttackMomentumPoint(minute=62, value=40.0),
        ]

    async def get_live_standings(self, league_id: str) -> List[LiveStandingsRow]:
        """Virtual in-play standings table."""
        return [
            LiveStandingsRow(rank=1, team_id="ARS", team_name="Arsenal", played=12, won=9, draw=2, lost=1, goals_for=28, goals_against=10, goal_diff=18, points=29, live_rank_delta=0),
            LiveStandingsRow(rank=2, team_id="MCI", team_name="Manchester City", played=12, won=8, draw=3, lost=1, goals_for=26, goals_against=11, goal_diff=15, points=27, live_rank_delta=0),
            LiveStandingsRow(rank=3, team_id="LIV", team_name="Liverpool", played=12, won=8, draw=2, lost=2, goals_for=24, goals_against=12, goal_diff=12, points=26, live_rank_delta=1),
            LiveStandingsRow(rank=4, team_id="CHE", team_name="Chelsea", played=12, won=6, draw=3, lost=3, goals_for=21, goals_against=15, goal_diff=6, points=21, live_rank_delta=-1),
        ]

    async def get_match_center(self, fixture_id: str) -> Optional[MatchCenterResponse]:
        """Consolidated match center bundle."""
        fixture = await self.get_fixture_details(fixture_id)
        if not fixture:
            return None

        events = await self.get_match_events(fixture_id)
        stats = await self.get_match_statistics(fixture_id)
        lineups = await self.get_match_lineups(fixture_id)
        momentum = await self.get_match_momentum(fixture_id)
        standings = await self.get_live_standings(fixture.league.id)

        home_goals = fixture.current_home_goals if fixture.current_home_goals is not None else 0
        away_goals = fixture.current_away_goals if fixture.current_away_goals is not None else 0

        return MatchCenterResponse(
            fixture_id=fixture_id,
            status=fixture.status,
            minute=fixture.live_minute,
            stoppage_minute=0,
            period="2H" if fixture.status == FixtureStatus.LIVE else None,
            score=MatchScoreState(
                home=home_goals,
                away=away_goals,
                halftime_home=1,
                halftime_away=0,
            ),
            aggregate_score={"home": 3, "away": 2} if fixture.league.id == "UCL" else None,
            penalty_score=None,
            events=events,
            statistics=stats,
            lineups=lineups,
            momentum=momentum,
            live_standings=standings,
        )
