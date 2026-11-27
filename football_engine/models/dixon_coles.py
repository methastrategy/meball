"""M4 Dixon & Coles (1997) Bivariate Poisson Football Score Model."""

from __future__ import annotations
import math
from typing import List, Tuple
import numpy as np


class DixonColesModel:
    def __init__(self, max_goals: int = 8):
        self.max_goals = max_goals

    @staticmethod
    def calculate_tau(x: int, y: int, lambda_home: float, lambda_away: float, rho: float) -> float:
        """
        Dixon-Coles adjustment parameter tau for low scores:
        - (0, 0): 1 - lambda_H * lambda_A * rho
        - (0, 1): 1 + lambda_H * rho
        - (1, 0): 1 + lambda_A * rho
        - (1, 1): 1 - rho
        - other: 1.0
        """
        if x == 0 and y == 0:
            return 1.0 - (lambda_home * lambda_away * rho)
        elif x == 0 and y == 1:
            return 1.0 + (lambda_home * rho)
        elif x == 1 and y == 0:
            return 1.0 + (lambda_away * rho)
        elif x == 1 and y == 1:
            return 1.0 - rho
        else:
            return 1.0

    @staticmethod
    def validate_rho_bounds(lambda_home: float, lambda_away: float, rho: float) -> float:
        """
        Clamps rho to ensure all tau values remain non-negative:
        max(-1/lambda_H, -1/lambda_A) <= rho <= min(1.0, 1/(lambda_H * lambda_A))
        """
        if lambda_home <= 1e-4 or lambda_away <= 1e-4:
            return 0.0

        lower_bound = max(-1.0 / lambda_home, -1.0 / lambda_away)
        upper_bound = min(1.0, 1.0 / (lambda_home * lambda_away))

        # Add a tiny epsilon margin to avoid numerical edge zero
        lower_bound = lower_bound + 1e-5
        upper_bound = upper_bound - 1e-5

        if lower_bound > upper_bound:
            return 0.0

        return float(np.clip(rho, lower_bound, upper_bound))

    def generate_score_matrix(
        self,
        lambda_home: float,
        lambda_away: float,
        rho: float = -0.05,
    ) -> np.ndarray:
        """
        Computes normalized joint score probability matrix M[x, y] = P(X=x, Y=y)
        over grid 0..max_goals x 0..max_goals.
        Guarantees:
        1. All probabilities >= 0
        2. sum(M) == 1.0
        """
        if lambda_home <= 0 or lambda_away <= 0:
            raise ValueError(f"Goal intensities must be positive: lambda_H={lambda_home}, lambda_A={lambda_away}")

        rho = self.validate_rho_bounds(lambda_home, lambda_away, rho)

        grid_size = self.max_goals + 1
        matrix = np.zeros((grid_size, grid_size), dtype=np.float64)

        # Precompute individual Poisson probabilities
        poiss_h = np.array([
            math.exp(-lambda_home) * (lambda_home**x) / math.factorial(x)
            for x in range(grid_size)
        ])
        poiss_a = np.array([
            math.exp(-lambda_away) * (lambda_away**y) / math.factorial(y)
            for y in range(grid_size)
        ])

        for x in range(grid_size):
            for y in range(grid_size):
                tau = self.calculate_tau(x, y, lambda_home, lambda_away, rho)
                # Ensure non-negativity
                prob = max(0.0, tau * poiss_h[x] * poiss_a[y])
                matrix[x, y] = prob

        # Check omitted tail mass
        total_mass = np.sum(matrix)
        omitted_mass = 1.0 - total_mass
        if omitted_mass > 0.005:
            # If tail mass is non-negligible, expand or flag warning
            pass

        # Normalize matrix so sum is strictly 1.0
        if total_mass > 0:
            matrix /= total_mass

        return matrix
