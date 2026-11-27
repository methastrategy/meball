"""M1 Dynamic Elo Rating System with venue adjustment and non-linear goal-difference scaling."""

from __future__ import annotations
import math
from typing import Tuple


class DynamicEloEngine:
    def __init__(
        self,
        default_rating: float = 1500.0,
        home_advantage: float = 65.0,
        k_factor: float = 24.0,
        mean_reversion_rate: float = 0.20,
    ):
        self.default_rating = default_rating
        self.home_advantage = home_advantage
        self.k_factor = k_factor
        self.mean_reversion_rate = mean_reversion_rate

    def calculate_expected_score(
        self,
        home_rating: float,
        away_rating: float,
        is_neutral_venue: bool = False,
    ) -> Tuple[float, float]:
        """
        Calculates expected match result score E in [0, 1] (win=1, draw=0.5, loss=0).
        E_H = 1 / (1 + 10^((R_A - R_H - H_adv) / 400))
        E_A = 1 - E_H
        """
        h_adv = 0.0 if is_neutral_venue else self.home_advantage
        diff = (away_rating - home_rating - h_adv) / 400.0
        e_home = 1.0 / (1.0 + math.pow(10.0, diff))
        e_away = 1.0 - e_home
        return (e_home, e_away)

    @staticmethod
    def calculate_goal_difference_multiplier(home_goals: int, away_goals: int) -> float:
        """
        Goal-difference scaling G to reward margin of victory without linear blowout distortion:
        - diff <= 1: G = 1.0
        - diff == 2: G = 1.5
        - diff >= 3: G = (11 + diff) / 8.0
        """
        diff = abs(home_goals - away_goals)
        if diff <= 1:
            return 1.0
        elif diff == 2:
            return 1.5
        else:
            return (11.0 + diff) / 8.0

    def update_ratings(
        self,
        home_rating: float,
        away_rating: float,
        home_goals: int,
        away_goals: int,
        is_neutral_venue: bool = False,
    ) -> Tuple[float, float]:
        """
        Performs post-match Elo update:
        R_new = R_old + K * G * (S - E)
        """
        e_home, e_away = self.calculate_expected_score(
            home_rating, away_rating, is_neutral_venue=is_neutral_venue
        )

        if home_goals > away_goals:
            s_home, s_away = 1.0, 0.0
        elif home_goals == away_goals:
            s_home, s_away = 0.5, 0.5
        else:
            s_home, s_away = 0.0, 1.0

        g = self.calculate_goal_difference_multiplier(home_goals, away_goals)

        delta_home = self.k_factor * g * (s_home - e_home)
        delta_away = self.k_factor * g * (s_away - e_away)

        new_home_rating = round(home_rating + delta_home, 2)
        new_away_rating = round(away_rating + delta_away, 2)

        return (new_home_rating, new_away_rating)

    def season_mean_regression(self, rating: float) -> float:
        """
        Regresses rating toward default league mean (1500) during off-season:
        R_regressed = (1 - c) * R + c * default_rating
        """
        return round((1.0 - self.mean_reversion_rate) * rating + self.mean_reversion_rate * self.default_rating, 2)
