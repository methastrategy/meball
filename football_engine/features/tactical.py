"""Tactical matchup interaction features and quantitative mismatch modeling."""

from __future__ import annotations
from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class TeamTacticalProfile:
    """Quantitative tactical dimensions derived from match tracking and event aggregates."""
    team_id: str
    pressing_intensity: float = 0.50  # [0.0, 1.0]: 1.0 = heavy high press (low PPDA), 0.0 = deep passive block
    buildup_directness: float = 0.50  # [0.0, 1.0]: 0.0 = short possession buildup in defensive third, 1.0 = direct route one
    defensive_line_height: float = 0.50  # [0.0, 1.0]: 1.0 = high offside line, 0.0 = deep penalty-box block
    counter_attack_frequency: float = 0.50  # [0.0, 1.0]: transition attack volume and speed
    set_piece_attack_efficiency: float = 0.50  # [0.0, 1.0]: dead-ball goal creation rate
    set_piece_defense_vulnerability: float = 0.50  # [0.0, 1.0]: vulnerability conceded on corners/freekicks
    flank_cross_propensity: float = 0.50  # [0.0, 1.0]: reliance on wide wing attacks and box deliveries
    aerial_duel_win_rate: float = 0.50  # [0.0, 1.0]: aerial dominance in defensive box


@dataclass
class TacticalMatchupReport:
    """Interaction analysis between two opposing tactical systems."""
    home_team_id: str
    away_team_id: str

    # Direct interaction terms
    home_pressing_vs_away_buildup: float
    away_pressing_vs_home_buildup: float
    high_line_vs_counter_exposure_home: float  # Danger faced by Home due to its high line vs Away counter
    high_line_vs_counter_exposure_away: float  # Danger faced by Away due to its high line vs Home counter
    set_piece_differential_home: float
    set_piece_differential_away: float
    aerial_cross_mismatch_home: float
    aerial_cross_mismatch_away: float

    # Bounded goal intensity adjustments: delta_lambda
    net_home_intensity_delta: float
    net_away_intensity_delta: float

    # Qualitative descriptive narratives (strictly labeled as qualitative)
    qualitative_narratives: List[str] = field(default_factory=list)


class TacticalMatchupEngine:
    """
    Evaluates systematic stylistic interactions between two football teams.
    Calculates pressing turnovers, transition exposures against high lines, and set-piece edges.
    """

    @staticmethod
    def _clamp(val: float, min_val: float = -0.35, max_val: float = 0.35) -> float:
        return max(min_val, min(max_val, val))

    def analyze_matchup(
        self,
        home: TeamTacticalProfile,
        away: TeamTacticalProfile,
    ) -> TacticalMatchupReport:
        """
        Calculates interaction metrics and goal rate offsets (lambda deltas)
        for home and away sides.
        """
        # 1. Pressing vs Buildup:
        # If Home presses high (>0.5) and Away tries short passing in defensive third (directness < 0.5),
        # Home creates high turnovers and transition shot volume.
        home_press_edge = 0.0
        if home.pressing_intensity > 0.5 and away.buildup_directness < 0.5:
            home_press_edge = (home.pressing_intensity - 0.5) * (0.5 - away.buildup_directness) * 0.8

        away_press_edge = 0.0
        if away.pressing_intensity > 0.5 and home.buildup_directness < 0.5:
            away_press_edge = (away.pressing_intensity - 0.5) * (0.5 - home.buildup_directness) * 0.8

        # 2. High Line vs Counter:
        # If Home has high defensive line (>0.5) and Away has high counter pace (>0.5),
        # Away exploits the space behind Home's defense.
        home_high_line_danger = 0.0
        if home.defensive_line_height > 0.5 and away.counter_attack_frequency > 0.5:
            home_high_line_danger = (home.defensive_line_height - 0.5) * (away.counter_attack_frequency - 0.5) * 0.9

        away_high_line_danger = 0.0
        if away.defensive_line_height > 0.5 and home.counter_attack_frequency > 0.5:
            away_high_line_danger = (away.defensive_line_height - 0.5) * (home.counter_attack_frequency - 0.5) * 0.9

        # 3. Set Piece Mismatches:
        # Home attack set pieces vs Away set piece vulnerability
        sp_diff_home = (
            (home.set_piece_attack_efficiency + away.set_piece_defense_vulnerability) / 2.0 - 0.5
        ) * 0.35

        sp_diff_away = (
            (away.set_piece_attack_efficiency + home.set_piece_defense_vulnerability) / 2.0 - 0.5
        ) * 0.35

        # 4. Flank Cross vs Aerial Box Defense:
        # Home crossing threat vs Away aerial weakness
        aerial_edge_home = 0.0
        if home.flank_cross_propensity > 0.5 and away.aerial_duel_win_rate < 0.5:
            aerial_edge_home = (home.flank_cross_propensity - 0.5) * (0.5 - away.aerial_duel_win_rate) * 0.6

        aerial_edge_away = 0.0
        if away.flank_cross_propensity > 0.5 and home.aerial_duel_win_rate < 0.5:
            aerial_edge_away = (away.flank_cross_propensity - 0.5) * (0.5 - home.aerial_duel_win_rate) * 0.6

        # Net intensity deltas
        # Home attacks with: home_press_edge + away_high_line_danger + sp_diff_home + aerial_edge_home
        # Away attacks with: away_press_edge + home_high_line_danger + sp_diff_away + aerial_edge_away
        raw_home_lambda_delta = (
            home_press_edge + away_high_line_danger + sp_diff_home + aerial_edge_home
        )
        raw_away_lambda_delta = (
            away_press_edge + home_high_line_danger + sp_diff_away + aerial_edge_away
        )

        net_home_delta = self._clamp(raw_home_lambda_delta, -0.35, 0.35)
        net_away_delta = self._clamp(raw_away_lambda_delta, -0.35, 0.35)

        # Generate evidence-grounded qualitative notes
        narratives = []
        if home_press_edge > 0.03:
            narratives.append(
                f"[Qualitative] Home high pressing ({home.pressing_intensity:.2f}) threatens Away possession buildup ({away.buildup_directness:.2f})"
            )
        if away_press_edge > 0.03:
            narratives.append(
                f"[Qualitative] Away high pressing ({away.pressing_intensity:.2f}) creates turnover risks for Home buildup ({home.buildup_directness:.2f})"
            )
        if home_high_line_danger > 0.03:
            narratives.append(
                f"[Qualitative] Home high line ({home.defensive_line_height:.2f}) exposed to Away transition pace ({away.counter_attack_frequency:.2f})"
            )
        if away_high_line_danger > 0.03:
            narratives.append(
                f"[Qualitative] Away high line ({away.defensive_line_height:.2f}) exposed to Home counter threat ({home.counter_attack_frequency:.2f})"
            )
        if sp_diff_home > 0.05:
            narratives.append(
                f"[Qualitative] Set-piece mismatch favors Home (Att: {home.set_piece_attack_efficiency:.2f} vs Def: {away.set_piece_defense_vulnerability:.2f})"
            )
        if sp_diff_away > 0.05:
            narratives.append(
                f"[Qualitative] Set-piece mismatch favors Away (Att: {away.set_piece_attack_efficiency:.2f} vs Def: {home.set_piece_defense_vulnerability:.2f})"
            )
        if aerial_edge_home > 0.02:
            narratives.append(
                f"[Qualitative] Home wide crosses ({home.flank_cross_propensity:.2f}) challenge Away aerial box clearance ({away.aerial_duel_win_rate:.2f})"
            )
        if aerial_edge_away > 0.02:
            narratives.append(
                f"[Qualitative] Away wide crosses ({away.flank_cross_propensity:.2f}) challenge Home aerial box clearance ({home.aerial_duel_win_rate:.2f})"
            )

        return TacticalMatchupReport(
            home_team_id=home.team_id,
            away_team_id=away.team_id,
            home_pressing_vs_away_buildup=round(home_press_edge, 4),
            away_pressing_vs_home_buildup=round(away_press_edge, 4),
            high_line_vs_counter_exposure_home=round(home_high_line_danger, 4),
            high_line_vs_counter_exposure_away=round(away_high_line_danger, 4),
            set_piece_differential_home=round(sp_diff_home, 4),
            set_piece_differential_away=round(sp_diff_away, 4),
            aerial_cross_mismatch_home=round(aerial_edge_home, 4),
            aerial_cross_mismatch_away=round(aerial_edge_away, 4),
            net_home_intensity_delta=round(net_home_delta, 4),
            net_away_intensity_delta=round(net_away_delta, 4),
            qualitative_narratives=narratives,
        )
