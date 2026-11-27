"""Player availability and replacement impact modeling with lineup scenario weighting."""

from __future__ import annotations
from dataclasses import dataclass, field
from enum import Enum
import math
from typing import Dict, List, Optional, Tuple
from football_engine.contracts.models import LineupStatus


class PlayerPosition(str, Enum):
    GK = "GK"
    DEF = "DEF"
    MID = "MID"
    FWD = "FWD"


class AvailabilityStatus(str, Enum):
    AVAILABLE = "AVAILABLE"
    QUESTIONABLE = "QUESTIONABLE"
    DOUBTFUL = "DOUBTFUL"
    UNAVAILABLE = "UNAVAILABLE"
    SUSPENDED = "SUSPENDED"
    INJURED = "INJURED"


@dataclass
class PlayerProfile:
    """Normalized player profile with per-90 metrics and empirical sample size."""
    player_id: str
    name: str
    position: PlayerPosition
    minutes_played_sample: int = 900
    attack_per_90: float = 1.0  # Normalized relative to league/team starter baseline (1.0 = avg)
    defense_per_90: float = 1.0  # Normalized (1.0 = avg, >1.0 suppresses opponent xG)
    role_importance: float = 1.0  # Tactical centrality factor (0.7 rotational to 1.4 star talisman)
    status: AvailabilityStatus = AvailabilityStatus.AVAILABLE

    def get_shrunk_ratings(self, prior_minutes: float = 450.0) -> Tuple[float, float]:
        """
        Applies empirical Bayes shrinkage towards position prior (1.0, 1.0).
        w = minutes / (minutes + prior_minutes)
        Prevents inflated impact estimates from very small sample sizes.
        """
        p_mins = max(0.0, float(prior_minutes))
        m = max(0.0, float(self.minutes_played_sample))
        w = m / (m + p_mins) if (m + p_mins) > 0 else 0.0

        shrunk_attack = w * self.attack_per_90 + (1.0 - w) * 1.0
        shrunk_defense = w * self.defense_per_90 + (1.0 - w) * 1.0
        return (round(shrunk_attack, 4), round(shrunk_defense, 4))


@dataclass
class PlayerAbsenceDelta:
    """Impact delta for an unavailable starter compared to their replacement."""
    starter: PlayerProfile
    replacement: Optional[PlayerProfile]
    expected_minutes_lost: float = 90.0
    attack_delta: float = 0.0
    defense_delta: float = 0.0


@dataclass
class LineupScenario:
    """A probable lineup configuration with associated occurrence probability."""
    scenario_id: str
    status: LineupStatus
    probability_weight: float
    starters: List[PlayerProfile]
    absent_players: List[PlayerProfile] = field(default_factory=list)
    net_attack_delta: float = 0.0
    net_defense_delta: float = 0.0


@dataclass
class TeamLineupImpact:
    """Aggregated team-level attack and defense rating adjustments across scenarios."""
    team_id: str
    status: LineupStatus
    lineup_certainty_score: float  # [0.0, 1.0]
    expected_attack_delta: float  # Additive adjustment to team attack rating
    expected_defense_delta: float  # Additive adjustment to team defense rating
    absent_starter_count: int
    replacement_details: List[PlayerAbsenceDelta] = field(default_factory=list)
    scenarios: List[LineupScenario] = field(default_factory=list)


class PlayerImpactEngine:
    """
    Quantifies the impact of player availability and squad rotation.
    Compares absent key starters against expected replacements using position-weighted,
    shrunk metrics across weighted lineup scenarios.
    """

    POSITION_WEIGHTS = {
        PlayerPosition.GK: {"attack": 0.05, "defense": 0.50},
        PlayerPosition.DEF: {"attack": 0.15, "defense": 0.45},
        PlayerPosition.MID: {"attack": 0.40, "defense": 0.35},
        PlayerPosition.FWD: {"attack": 0.50, "defense": 0.10},
    }

    STATUS_CERTAINTY = {
        LineupStatus.CONFIRMED: 1.0,
        LineupStatus.PROBABLE: 0.82,
        LineupStatus.PREDICTED: 0.65,
        LineupStatus.UNKNOWN: 0.40,
        LineupStatus.UNAVAILABLE: 0.20,
    }

    def evaluate_player_absence(
        self,
        starter: PlayerProfile,
        replacement: Optional[PlayerProfile] = None,
        expected_minutes_lost: float = 90.0,
    ) -> PlayerAbsenceDelta:
        """
        Calculates net change in team attack and defense when a starter is absent.
        If replacement is None, an average bench replacement (shrunk 0.85 rating) is assumed.
        """
        s_att, s_def = starter.get_shrunk_ratings()

        if replacement is not None:
            r_att, r_def = replacement.get_shrunk_ratings()
        else:
            # Baseline replacement: replacement level is typically ~15% below average starter
            r_att, r_def = (0.85, 0.85)

        mins_fraction = min(1.0, max(0.0, expected_minutes_lost / 90.0))
        pos_weights = self.POSITION_WEIGHTS.get(
            starter.position, {"attack": 0.25, "defense": 0.25}
        )

        # Delta = (Replacement - Starter) * mins_fraction * role_importance * position_weight
        att_delta = (r_att - s_att) * mins_fraction * starter.role_importance * pos_weights["attack"]
        def_delta = (r_def - s_def) * mins_fraction * starter.role_importance * pos_weights["defense"]

        # Clamp single player delta to [-0.35, 0.35] to prevent anomalous runaway
        att_delta = max(-0.35, min(0.35, att_delta))
        def_delta = max(-0.35, min(0.35, def_delta))

        return PlayerAbsenceDelta(
            starter=starter,
            replacement=replacement,
            expected_minutes_lost=expected_minutes_lost,
            attack_delta=round(att_delta, 4),
            defense_delta=round(def_delta, 4),
        )

    def evaluate_lineup_scenario(
        self,
        scenario_id: str,
        status: LineupStatus,
        probability_weight: float,
        starters: List[PlayerProfile],
        absent_starters: List[Tuple[PlayerProfile, Optional[PlayerProfile]]],
    ) -> LineupScenario:
        """
        Evaluates a complete lineup scenario by aggregating absences and replacements.
        """
        total_att = 0.0
        total_def = 0.0
        absent_profiles = []

        for starter, repl in absent_starters:
            absent_profiles.append(starter)
            delta = self.evaluate_player_absence(starter, repl)
            total_att += delta.attack_delta
            total_def += delta.defense_delta

        return LineupScenario(
            scenario_id=scenario_id,
            status=status,
            probability_weight=probability_weight,
            starters=starters,
            absent_players=absent_profiles,
            net_attack_delta=round(total_att, 4),
            net_defense_delta=round(total_def, 4),
        )

    def aggregate_scenarios(
        self,
        team_id: str,
        scenarios: List[LineupScenario],
        status: LineupStatus = LineupStatus.PREDICTED,
        absent_details: Optional[List[PlayerAbsenceDelta]] = None,
    ) -> TeamLineupImpact:
        """
        Produces expectation of attack/defense impact weighted across all probable scenarios.
        Normalized: sum(weights) = 1.0.
        """
        if not scenarios:
            base_certainty = self.STATUS_CERTAINTY.get(status, 0.65)
            return TeamLineupImpact(
                team_id=team_id,
                status=status,
                lineup_certainty_score=base_certainty,
                expected_attack_delta=0.0,
                expected_defense_delta=0.0,
                absent_starter_count=len(absent_details or []),
                replacement_details=absent_details or [],
                scenarios=[],
            )

        total_weight = sum(max(0.0, s.probability_weight) for s in scenarios)
        if total_weight <= 1e-6:
            normalized_scenarios = [
                LineupScenario(
                    scenario_id=s.scenario_id,
                    status=s.status,
                    probability_weight=1.0 / len(scenarios),
                    starters=s.starters,
                    absent_players=s.absent_players,
                    net_attack_delta=s.net_attack_delta,
                    net_defense_delta=s.net_defense_delta,
                )
                for s in scenarios
            ]
        else:
            normalized_scenarios = [
                LineupScenario(
                    scenario_id=s.scenario_id,
                    status=s.status,
                    probability_weight=max(0.0, s.probability_weight) / total_weight,
                    starters=s.starters,
                    absent_players=s.absent_players,
                    net_attack_delta=s.net_attack_delta,
                    net_defense_delta=s.net_defense_delta,
                )
                for s in scenarios
            ]

        expected_att = sum(s.probability_weight * s.net_attack_delta for s in normalized_scenarios)
        expected_def = sum(s.probability_weight * s.net_defense_delta for s in normalized_scenarios)

        # Probability-weighted certainty score across scenarios
        weighted_certainty = sum(
            s.probability_weight * self.STATUS_CERTAINTY.get(s.status, 0.65)
            for s in normalized_scenarios
        )
        certainty = round(weighted_certainty, 2)

        # Modal status determined by highest probability scenario
        modal_scenario = max(normalized_scenarios, key=lambda s: s.probability_weight)
        resolved_status = modal_scenario.status if modal_scenario.probability_weight > 0.35 else status

        all_absent_ids = set()
        for s in normalized_scenarios:
            for p in s.absent_players:
                all_absent_ids.add(p.player_id)

        return TeamLineupImpact(
            team_id=team_id,
            status=resolved_status,
            lineup_certainty_score=certainty,
            expected_attack_delta=round(expected_att, 4),
            expected_defense_delta=round(expected_def, 4),
            absent_starter_count=len(all_absent_ids),
            replacement_details=absent_details or [],
            scenarios=normalized_scenarios,
        )
