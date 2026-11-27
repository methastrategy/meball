"""Feature extraction and engineering."""

from football_engine.features.form import (
    MatchHistoryEntry,
    MultiWindowFormReport,
    calculate_time_weight,
    calculate_opponent_adjusted_form,
    calculate_residual_variance,
    calculate_multi_window_form,
)
from football_engine.features.league_strength import (
    CompetitionTierInfo,
    LeagueProfile,
    LeagueStrengthEngine,
)
from football_engine.features.player_impact import (
    AvailabilityStatus,
    LineupScenario,
    PlayerAbsenceDelta,
    PlayerImpactEngine,
    PlayerPosition,
    PlayerProfile,
    TeamLineupImpact,
)
from football_engine.features.snapshot import (
    FeatureSnapshotGenerator,
    FeatureSnapshotRecord,
)
from football_engine.features.tactical import (
    TacticalMatchupEngine,
    TacticalMatchupReport,
    TeamTacticalProfile,
)

__all__ = [
    "MatchHistoryEntry",
    "MultiWindowFormReport",
    "calculate_time_weight",
    "calculate_opponent_adjusted_form",
    "calculate_residual_variance",
    "calculate_multi_window_form",
    "CompetitionTierInfo",
    "LeagueProfile",
    "LeagueStrengthEngine",
    "AvailabilityStatus",
    "LineupScenario",
    "PlayerAbsenceDelta",
    "PlayerImpactEngine",
    "PlayerPosition",
    "PlayerProfile",
    "TeamLineupImpact",
    "TacticalMatchupEngine",
    "TacticalMatchupReport",
    "TeamTacticalProfile",
    "FeatureSnapshotRecord",
    "FeatureSnapshotGenerator",
]
