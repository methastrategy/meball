"""Feature engineering for time-decay form and opponent-adjusted residuals."""

from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime, timezone
import math
from typing import List, Optional, Tuple


@dataclass
class MatchHistoryEntry:
    match_date: datetime
    actual_score_points: float  # 1.0 (win), 0.5 (draw), 0.0 (loss)
    expected_score_points: float  # Pre-match Elo expectation E in [0, 1]
    goals_for: int
    goals_against: int
    is_home: bool
    coach_id: Optional[str] = None


@dataclass
class MultiWindowFormReport:
    """Multi-window time-decay form report across standard half-life horizons."""
    form_15d: float
    form_30d: float
    form_60d: float
    form_90d: float
    residual_mean: float
    residual_variance: float
    net_goal_difference: int
    matches_evaluated: int
    as_of_date: datetime


def calculate_time_weight(days_elapsed: float, half_life_days: float = 45.0) -> float:
    """
    Exponential decay weight: w = 2^(-t / h)
    """
    if half_life_days <= 0:
        raise ValueError(f"half_life_days must be strictly positive, got {half_life_days}")
    if days_elapsed < 0:
        days_elapsed = 0.0
    return float(math.pow(2.0, -days_elapsed / half_life_days))


def _filter_and_sort_history(
    history: List[MatchHistoryEntry],
    as_of_date: datetime,
    max_matches: int = 10,
) -> List[Tuple[MatchHistoryEntry, datetime]]:
    """Helper to enforce strict point-in-time filtering and sort most recent first."""
    if not history:
        return []

    if as_of_date.tzinfo is None:
        as_of_date = as_of_date.replace(tzinfo=timezone.utc)

    valid_history = []
    for m in history:
        m_date = m.match_date if m.match_date.tzinfo else m.match_date.replace(tzinfo=timezone.utc)
        if m_date <= as_of_date:
            valid_history.append((m, m_date))

    if not valid_history:
        return []

    return sorted(valid_history, key=lambda pair: pair[1], reverse=True)[:max_matches]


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
    sorted_history = _filter_and_sort_history(history, as_of_date, max_matches=max_matches)
    if not sorted_history:
        return 0.0

    weighted_residual_sum = 0.0
    total_weight = 0.0

    if as_of_date.tzinfo is None:
        as_of_date = as_of_date.replace(tzinfo=timezone.utc)

    for m, m_date in sorted_history:
        days = (as_of_date - m_date).total_seconds() / 86400.0
        weight = calculate_time_weight(days, half_life_days=half_life_days)

        if current_coach_id and m.coach_id and m.coach_id != current_coach_id:
            weight *= 0.5

        residual = m.actual_score_points - m.expected_score_points
        weighted_residual_sum += weight * residual
        total_weight += weight

    if total_weight <= 1e-6:
        return 0.0

    return float(weighted_residual_sum / total_weight)


def calculate_residual_variance(
    history: List[MatchHistoryEntry],
    as_of_date: datetime,
    half_life_days: float = 45.0,
    max_matches: int = 10,
    current_coach_id: Optional[str] = None,
) -> float:
    """
    Calculates weighted residual variance to quantify team performance inconsistency/volatility:
    V = sum(w_i * (r_i - mean_r)^2) / sum(w_i)
    """
    sorted_history = _filter_and_sort_history(history, as_of_date, max_matches=max_matches)
    if len(sorted_history) < 2:
        return 0.0

    mean_form = calculate_opponent_adjusted_form(
        history,
        as_of_date=as_of_date,
        half_life_days=half_life_days,
        max_matches=max_matches,
        current_coach_id=current_coach_id,
    )

    if as_of_date.tzinfo is None:
        as_of_date = as_of_date.replace(tzinfo=timezone.utc)

    weighted_sq_diff = 0.0
    total_weight = 0.0

    for m, m_date in sorted_history:
        days = (as_of_date - m_date).total_seconds() / 86400.0
        weight = calculate_time_weight(days, half_life_days=half_life_days)

        if current_coach_id and m.coach_id and m.coach_id != current_coach_id:
            weight *= 0.5

        residual = m.actual_score_points - m.expected_score_points
        weighted_sq_diff += weight * math.pow(residual - mean_form, 2)
        total_weight += weight

    if total_weight <= 1e-6:
        return 0.0

    return float(weighted_sq_diff / total_weight)


def calculate_multi_window_form(
    history: List[MatchHistoryEntry],
    as_of_date: datetime,
    half_lives: Tuple[float, float, float, float] = (15.0, 30.0, 60.0, 90.0),
    max_matches: int = 20,
    current_coach_id: Optional[str] = None,
) -> MultiWindowFormReport:
    """
    Calculates multi-window time-decay form across standard windows (15, 30, 60, 90 days),
    along with overall residual mean, inconsistency variance, and net goal difference.
    """
    if as_of_date.tzinfo is None:
        as_of_date = as_of_date.replace(tzinfo=timezone.utc)

    sorted_history = _filter_and_sort_history(history, as_of_date, max_matches=max_matches)

    form_15 = calculate_opponent_adjusted_form(
        history, as_of_date, half_life_days=half_lives[0], max_matches=max_matches, current_coach_id=current_coach_id
    )
    form_30 = calculate_opponent_adjusted_form(
        history, as_of_date, half_life_days=half_lives[1], max_matches=max_matches, current_coach_id=current_coach_id
    )
    form_60 = calculate_opponent_adjusted_form(
        history, as_of_date, half_life_days=half_lives[2], max_matches=max_matches, current_coach_id=current_coach_id
    )
    form_90 = calculate_opponent_adjusted_form(
        history, as_of_date, half_life_days=half_lives[3], max_matches=max_matches, current_coach_id=current_coach_id
    )

    variance = calculate_residual_variance(
        history, as_of_date, half_life_days=45.0, max_matches=max_matches, current_coach_id=current_coach_id
    )

    net_gd = sum(m.goals_for - m.goals_against for m, _ in sorted_history)
    mean_form = form_45 = calculate_opponent_adjusted_form(
        history, as_of_date, half_life_days=45.0, max_matches=max_matches, current_coach_id=current_coach_id
    )

    return MultiWindowFormReport(
        form_15d=round(form_15, 4),
        form_30d=round(form_30, 4),
        form_60d=round(form_60, 4),
        form_90d=round(form_90, 4),
        residual_mean=round(mean_form, 4),
        residual_variance=round(variance, 4),
        net_goal_difference=net_gd,
        matches_evaluated=len(sorted_history),
        as_of_date=as_of_date,
    )

