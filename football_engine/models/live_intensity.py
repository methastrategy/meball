"""M10 Live conditional goal intensity and state-dependent in-play progression."""

from __future__ import annotations
import math
from typing import Optional, Tuple


def calculate_live_conditional_intensity(
    pre_match_lambda_home: float,
    pre_match_lambda_away: float,
    current_minute: int,
    current_home_goals: int,
    current_away_goals: int,
    home_red_cards: int = 0,
    away_red_cards: int = 0,
    match_duration_minutes: int = 90,
    stoppage_minutes: Optional[int] = None,
    max_stoppage_minutes: int = 15,
) -> Tuple[float, float]:
    """
    Computes remaining expected goals lambda_rem for Home and Away in the remaining match duration.
    
    Adjusted by:
    1. Time remaining in match, including stoppage / added time (>90 min).
    2. Score-state urgency (trailing teams push harder, leading teams protect).
    3. Manpower handicap (each red card reduces attacking output by ~25% and boosts opponent output by ~20%).
    4. Continuous monotonic decay to 0.0 with bounded finite duration (no runaway floor).
    """
    if match_duration_minutes <= 0:
        raise ValueError("match_duration_minutes must be positive")

    eff_minute = max(0, current_minute)

    # Determine remaining match duration
    if stoppage_minutes is not None:
        eff_stoppage = max(0, stoppage_minutes)
        total_duration = match_duration_minutes + eff_stoppage
        if eff_minute >= total_duration:
            return (0.0, 0.0)
        remaining_minutes = float(total_duration - eff_minute)
    else:
        # Stoppage time not explicitly specified
        if eff_minute == match_duration_minutes:
            return (0.0, 0.0)
        elif eff_minute < match_duration_minutes:
            remaining_minutes = float(match_duration_minutes - eff_minute)
        else:
            # Match is in-play past regulation duration (unannounced stoppage time)
            def_stoppage = 5
            max_stoppage = max(def_stoppage, max_stoppage_minutes)
            if eff_minute >= match_duration_minutes + max_stoppage:
                return (0.0, 0.0)
            elif eff_minute <= match_duration_minutes + def_stoppage - 1:
                remaining_minutes = float(match_duration_minutes + def_stoppage - eff_minute)
            else:
                # Monotonic decay beyond default stoppage duration to 0.0 at max_stoppage
                extra_elapsed = eff_minute - (match_duration_minutes + def_stoppage)
                decay_steps = max_stoppage - def_stoppage
                if extra_elapsed < decay_steps:
                    remaining_minutes = round(0.5 ** (extra_elapsed + 1), 4)
                else:
                    return (0.0, 0.0)

    # Remaining time ratio relative to standard regulation pace
    remaining_time_ratio = remaining_minutes / float(match_duration_minutes)

    # Base linear scaling
    rem_h = pre_match_lambda_home * remaining_time_ratio
    rem_a = pre_match_lambda_away * remaining_time_ratio

    # Game-state urgency factor
    goal_diff = current_home_goals - current_away_goals
    if goal_diff > 0:
        # Home leading: Home attack drops slightly (-10%), Away pushes aggressively (+15%)
        rem_h *= 0.90
        rem_a *= 1.15
    elif goal_diff < 0:
        # Away leading: Away attack drops slightly (-10%), Home pushes aggressively (+15%)
        rem_h *= 1.15
        rem_a *= 0.90

    # Red card manpower adjustment
    h_reds = max(0, home_red_cards)
    a_reds = max(0, away_red_cards)

    if h_reds > 0:
        rem_h *= math.pow(0.75, h_reds)
        rem_a *= math.pow(1.20, h_reds)

    if a_reds > 0:
        rem_a *= math.pow(0.75, a_reds)
        rem_h *= math.pow(1.20, a_reds)

    # Zero artificial floor: natural decay to 0.0 without static clamp
    return (round(max(0.0, rem_h), 4), round(max(0.0, rem_a), 4))

