"""Feature engineering for time-decay form and opponent-adjusted residuals."""

from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime, timezone
import math
from typing import List, Optional


@dataclass
class MatchHistoryEntry:
    match_date: datetime
    actual_score_points: float  # 1.0 (win), 0.5 (draw), 0.0 (loss)
    expected_score_points: float  # Pre-match Elo expectation E in [0, 1]
    goals_for: int
    goals_against: int
    is_home: bool
    coach_id: Optional[str] = None


def calculate_time_weight(days_elapsed: float, half_life_days: float = 45.0) -> float:
    """
    Exponential decay weight: w = 2^(-t / h)
    """
    if days_elapsed < 0:
        days_elapsed = 0.0
    return float(math.pow(2.0, -days_elapsed / half_life_days))


def calculate_opponent_adjusted_form(
    history: List[MatchHistoryEntry],
    as_of_date: datetime,
    half_life_days: float = 45.0,
    max_matches: int = 10,
    current_coach_id: Optional[str] = None,
) -> float:
    """
    Calculates opponent-adjusted form score from historical matches.
    Residual: r_i = S_i - E_i
    Weighted Form = sum(w_i * r_i) / sum(w_i)
    
    If coach changed, matches under prior coach have their weights discounted by 50%.
    """
    if not history:
        return 0.0

    # Ensure UTC timezone comparability
    if as_of_date.tzinfo is None:
        as_of_date = as_of_date.replace(tzinfo=timezone.utc)

    # Point-in-time filter: strictly eliminate future records BEFORE taking max_matches
    valid_history = []
    for m in history:
        m_date = m.match_date if m.match_date.tzinfo else m.match_date.replace(tzinfo=timezone.utc)
        if m_date <= as_of_date:
            valid_history.append((m, m_date))

    if not valid_history:
        return 0.0

    # Sort most recent first and take up to max_matches
    sorted_history = sorted(
        valid_history,
        key=lambda pair: pair[1],
        reverse=True,
    )[:max_matches]

    weighted_residual_sum = 0.0
    total_weight = 0.0

    for m, m_date in sorted_history:
        days = (as_of_date - m_date).total_seconds() / 86400.0
        weight = calculate_time_weight(days, half_life_days=half_life_days)

        # Downweight prior coach if current coach is known and differs
        if current_coach_id and m.coach_id and m.coach_id != current_coach_id:
            weight *= 0.5

        residual = m.actual_score_points - m.expected_score_points
        weighted_residual_sum += weight * residual
        total_weight += weight

    if total_weight <= 1e-6:
        return 0.0

    return float(weighted_residual_sum / total_weight)
