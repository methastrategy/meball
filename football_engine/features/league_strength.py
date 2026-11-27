"""Cross-league strength offsets and competition tier normalization engine."""

from __future__ import annotations
from dataclasses import dataclass, field
from typing import Dict, Optional


@dataclass(frozen=True)
class CompetitionTierInfo:
    """Competition tier metadata and standard baseline prior."""
    tier: int
    name: str
    base_elo_offset: float
    attack_multiplier: float = 1.0
    defense_multiplier: float = 1.0


@dataclass
class LeagueProfile:
    """Quantitative league profile with cross-league offset and sample size."""
    league_id: str
    name: str
    country: str
    tier: int
    elo_offset: float
    attack_multiplier: float = 1.0
    defense_multiplier: float = 1.0
    sample_interleague_matches: int = 50


class LeagueStrengthEngine:
    """
    Learns and applies cross-league strength offsets and competition tier normalization.
    Ensures ratings from different leagues (e.g. Premier League vs Championship or Eredivisie)
    are mathematically comparable without double-counting league and team ratings.
    """

    TIER_DEFAULTS: Dict[int, CompetitionTierInfo] = {
        1: CompetitionTierInfo(tier=1, name="Tier 1: Elite Domestic & UCL Knockouts", base_elo_offset=120.0),
        2: CompetitionTierInfo(tier=2, name="Tier 2: Major European & Europa League", base_elo_offset=50.0),
        3: CompetitionTierInfo(tier=3, name="Tier 3: Secondary Domestic & Conference League", base_elo_offset=0.0),
        4: CompetitionTierInfo(tier=4, name="Tier 4: Sub-regional & Mid-tier Domestic", base_elo_offset=-60.0),
        5: CompetitionTierInfo(tier=5, name="Tier 5: Lower Domestic & Semi-pro", base_elo_offset=-130.0),
    }

    def __init__(self, custom_profiles: Optional[Dict[str, LeagueProfile]] = None):
        self._profiles: Dict[str, LeagueProfile] = {}
        self._initialize_default_profiles()
        if custom_profiles:
            self._profiles.update(custom_profiles)

    def _initialize_default_profiles(self) -> None:
        """Seed default cross-league calibrations based on international benchmarks."""
        defaults = [
            LeagueProfile("PL", "Premier League", "England", 1, elo_offset=140.0, sample_interleague_matches=120),
            LeagueProfile("LL", "La Liga", "Spain", 1, elo_offset=120.0, sample_interleague_matches=110),
            LeagueProfile("BL", "Bundesliga", "Germany", 1, elo_offset=110.0, sample_interleague_matches=95),
            LeagueProfile("SA", "Serie A", "Italy", 1, elo_offset=105.0, sample_interleague_matches=90),
            LeagueProfile("L1", "Ligue 1", "France", 2, elo_offset=55.0, sample_interleague_matches=75),
            LeagueProfile("UCL", "UEFA Champions League", "Europe", 1, elo_offset=150.0, sample_interleague_matches=250),
            LeagueProfile("UEL", "UEFA Europa League", "Europe", 2, elo_offset=60.0, sample_interleague_matches=180),
            LeagueProfile("UECL", "UEFA Conference League", "Europe", 3, elo_offset=10.0, sample_interleague_matches=130),
            LeagueProfile("CHA", "EFL Championship", "England", 3, elo_offset=-15.0, sample_interleague_matches=40),
            LeagueProfile("ERE", "Eredivisie", "Netherlands", 2, elo_offset=45.0, sample_interleague_matches=60),
            LeagueProfile("POR", "Primeira Liga", "Portugal", 2, elo_offset=50.0, sample_interleague_matches=65),
            LeagueProfile("SPL", "Scottish Premiership", "Scotland", 4, elo_offset=-50.0, sample_interleague_matches=35),
        ]
        for p in defaults:
            self._profiles[p.league_id.upper()] = p

    def get_league_profile(self, league_id: str) -> LeagueProfile:
        """Retrieves profile or constructs fallback tier-3 baseline."""
        key = league_id.upper() if league_id else "DEFAULT"
        if key in self._profiles:
            return self._profiles[key]

        # Unknown league fallback: Tier 3 baseline
        return LeagueProfile(
            league_id=league_id or "UNKNOWN",
            name=f"Competition {league_id}",
            country="Unknown",
            tier=3,
            elo_offset=0.0,
            sample_interleague_matches=5,
        )

    def get_league_offset(self, league_id: str) -> float:
        """Returns Elo rating offset for the league."""
        return self.get_league_profile(league_id).elo_offset

    def normalize_rating_cross_league(
        self,
        team_rating: float,
        source_league_id: str,
        target_league_id: Optional[str] = None,
    ) -> float:
        """
        Normalizes team rating across league tiers.
        If target_league_id is None, normalizes to canonical absolute baseline (Tier 3 offset 0.0).
        Normalized = team_rating + source_offset - target_offset.
        """
        source_offset = self.get_league_offset(source_league_id)
        target_offset = self.get_league_offset(target_league_id) if target_league_id else 0.0
        return float(team_rating + source_offset - target_offset)

    def calculate_cross_league_matchup_delta(
        self,
        home_rating: float,
        home_league_id: str,
        away_rating: float,
        away_league_id: str,
        is_neutral: bool = False,
        home_advantage: float = 65.0,
    ) -> float:
        """
        Calculates total effective rating difference between home and away team
        taking into account their respective league strength offsets and venue.
        Delta = (home_rating + home_offset + home_adv) - (away_rating + away_offset).
        """
        home_offset = self.get_league_offset(home_league_id)
        away_offset = self.get_league_offset(away_league_id)
        h_adv = 0.0 if is_neutral else home_advantage

        effective_home = home_rating + home_offset + h_adv
        effective_away = away_rating + away_offset
        return float(effective_home - effective_away)

    def apply_hierarchical_shrinkage(
        self,
        observed_offset: float,
        sample_size: int,
        tier: int,
        prior_weight: int = 25,
    ) -> float:
        """
        Regularizes raw inter-league sample offsets towards the competition tier prior:
        smoothed_offset = (n * observed + prior_weight * tier_prior) / (n + prior_weight)
        Prevents small-sample noise from distorting cross-league predictions.
        """
        tier_info = self.TIER_DEFAULTS.get(tier, self.TIER_DEFAULTS[3])
        prior_offset = tier_info.base_elo_offset
        
        n = max(0, sample_size)
        smoothed = (n * observed_offset + prior_weight * prior_offset) / (n + prior_weight)
        return float(round(smoothed, 2))

    def register_league_profile(self, profile: LeagueProfile) -> None:
        """Registers or overrides a league profile."""
        self._profiles[profile.league_id.upper()] = profile
