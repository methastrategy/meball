"""M0 Naive empirical baseline model."""

from typing import Tuple


class EmpiricalBaselineModel:
    """
    Standard naive baseline reflecting long-term major league averages:
    Approx ~45% Home Win, ~25% Draw, ~30% Away Win.
    """

    def __init__(self, p_home: float = 0.45, p_draw: float = 0.25, p_away: float = 0.30):
        total = p_home + p_draw + p_away
        self.p_home = p_home / total
        self.p_draw = p_draw / total
        self.p_away = p_away / total

    def predict_1x2(self) -> Tuple[float, float, float]:
        return (self.p_home, self.p_draw, self.p_away)
