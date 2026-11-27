"""Automated tests for Phase 5 Advanced Features:
Multi-window form residuals, League strength offsets, Player replacement impact, Tactical matchups,
and Point-in-Time snapshot temporal integrity.
"""

from datetime import datetime, timedelta, timezone
import math
import uuid
import pytest

from football_engine.contracts.models import LineupStatus
from football_engine.features.form import (
    MatchHistoryEntry,
    calculate_multi_window_form,
    calculate_residual_variance,
    calculate_time_weight,
)
from football_engine.features.league_strength import (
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


# ==============================================================================
# 1. Multi-Window Time Decay Form & Residual Variance
# ==============================================================================

def test_multi_window_form_ordering_and_recency():
    as_of = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)

    # Team had great performance 10 days ago (S=1.0, E=0.3 -> residual = +0.7)
    # But poor performance 80 days ago (S=0.0, E=0.7 -> residual = -0.7)
    history = [
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=10),
            actual_score_points=1.0,
            expected_score_points=0.3,
            goals_for=3,
            goals_against=0,
            is_home=True,
        ),
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=80),
            actual_score_points=0.0,
            expected_score_points=0.7,
            goals_for=0,
            goals_against=2,
            is_home=False,
        ),
    ]

    report = calculate_multi_window_form(history, as_of_date=as_of)

    # 15d window should be much higher than 90d window because 80-day old match is heavily decayed
    assert report.form_15d > report.form_90d
    assert report.form_15d > 0.0
    assert report.net_goal_difference == (3 - 0) + (0 - 2)
    assert report.matches_evaluated == 2


def test_residual_variance_inconsistency():
    as_of = datetime(2026, 11, 27, 12, 0, tzinfo=timezone.utc)

    # Team with completely consistent performance (same residual +0.2)
    consistent_history = [
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=5),
            actual_score_points=1.0,
            expected_score_points=0.8,
            goals_for=2,
            goals_against=1,
            is_home=True,
        ),
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=12),
            actual_score_points=1.0,
            expected_score_points=0.8,
            goals_for=2,
            goals_against=1,
            is_home=False,
        ),
    ]
    var_consistent = calculate_residual_variance(consistent_history, as_of_date=as_of)
    assert math.isclose(var_consistent, 0.0, abs_tol=1e-5)

    # Team with wild oscillation (+0.6 then -0.6)
    volatile_history = [
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=5),
            actual_score_points=1.0,
            expected_score_points=0.4,
            goals_for=3,
            goals_against=0,
            is_home=True,
        ),
        MatchHistoryEntry(
            match_date=as_of - timedelta(days=12),
            actual_score_points=0.0,
            expected_score_points=0.6,
            goals_for=0,
            goals_against=3,
            is_home=False,
        ),
    ]
    var_volatile = calculate_residual_variance(volatile_history, as_of_date=as_of)
    assert var_volatile > 0.15


# ==============================================================================
# 2. Cross-League Strength Offsets & Tier Normalization
# ==============================================================================

def test_cross_league_offsets_and_matchup_delta():
    engine = LeagueStrengthEngine()

    pl_offset = engine.get_league_offset("PL")  # +140
    cha_offset = engine.get_league_offset("CHA")  # -15

    assert pl_offset > cha_offset

    # Normalizing a 1600 Championship team to PL context
    normalized_to_pl = engine.normalize_rating_cross_league(
        team_rating=1600.0,
        source_league_id="CHA",
        target_league_id="PL",
    )
    # Expected: 1600 + (-15) - (+140) = 1445
    assert math.isclose(normalized_to_pl, 1445.0, abs_tol=1e-3)

    # Cross-league matchup: PL home (1700) vs CHA away (1600) with 65 home advantage
    delta = engine.calculate_cross_league_matchup_delta(
        home_rating=1700.0,
        home_league_id="PL",
        away_rating=1600.0,
        away_league_id="CHA",
        is_neutral=False,
        home_advantage=65.0,
    )
    # Home: 1700 + 140 + 65 = 1905
    # Away: 1600 + (-15) = 1585
    # Delta: 1905 - 1585 = 320
    assert math.isclose(delta, 320.0, abs_tol=1e-3)


def test_hierarchical_shrinkage_league():
    engine = LeagueStrengthEngine()

    # Small sample (n=5) with extreme offset (+200) for a Tier 3 league (prior = 0.0)
    # Prior weight = 25
    # Smoothed = (5 * 200 + 25 * 0) / (30) = 1000 / 30 = 33.33
    shrunk_small = engine.apply_hierarchical_shrinkage(
        observed_offset=200.0,
        sample_size=5,
        tier=3,
        prior_weight=25,
    )
    assert math.isclose(shrunk_small, 33.33, abs_tol=0.1)

    # Large sample (n=500) preserves observed offset
    shrunk_large = engine.apply_hierarchical_shrinkage(
        observed_offset=200.0,
        sample_size=500,
        tier=3,
        prior_weight=25,
    )
    assert shrunk_large > 190.0


# ==============================================================================
# 3. Player Availability & Replacement Impact
# ==============================================================================

def test_player_shrinkage_and_replacement_delta():
    engine = PlayerImpactEngine()

    star_striker = PlayerProfile(
        player_id="star_9",
        name="Star Forward",
        position=PlayerPosition.FWD,
        minutes_played_sample=1800,
        attack_per_90=1.65,
        defense_per_90=1.0,
        role_importance=1.35,
        status=AvailabilityStatus.INJURED,
    )

    young_backup = PlayerProfile(
        player_id="backup_19",
        name="Academy Forward",
        position=PlayerPosition.FWD,
        minutes_played_sample=90,  # Small sample: will shrink towards 1.0
        attack_per_90=1.10,
        defense_per_90=1.0,
        role_importance=0.8,
        status=AvailabilityStatus.AVAILABLE,
    )

    # Star ratings have little shrinkage due to 1800 mins
    s_att, _ = star_striker.get_shrunk_ratings()
    assert s_att > 1.50

    # Young backup shrinks significantly towards 1.0 (90 / (90 + 450) = 0.1667 weight)
    b_att, _ = young_backup.get_shrunk_ratings()
    assert b_att < 1.05

    absence_impact = engine.evaluate_player_absence(star_striker, young_backup)
    # When star is absent and replaced by backup, attack delta must be negative!
    assert absence_impact.attack_delta < -0.10
    # Defense delta for forward is negligible or near 0
    assert math.isclose(absence_impact.defense_delta, 0.0, abs_tol=0.05)


def test_lineup_scenario_aggregation():
    engine = PlayerImpactEngine()

    star = PlayerProfile(
        player_id="mid_1",
        name="Playmaker",
        position=PlayerPosition.MID,
        minutes_played_sample=1500,
        attack_per_90=1.5,
        defense_per_90=1.2,
        role_importance=1.2,
    )

    # Scenario 1: Star plays (Prob = 0.70)
    scen1 = LineupScenario(
        scenario_id="scen_star_starts",
        status=LineupStatus.PROBABLE,
        probability_weight=0.70,
        starters=[star],
        absent_players=[],
        net_attack_delta=0.0,
        net_defense_delta=0.0,
    )

    # Scenario 2: Star misses out, bench player starts (Prob = 0.30)
    scen2 = LineupScenario(
        scenario_id="scen_star_absent",
        status=LineupStatus.PROBABLE,
        probability_weight=0.30,
        starters=[],
        absent_players=[star],
        net_attack_delta=-0.15,
        net_defense_delta=-0.08,
    )

    impact = engine.aggregate_scenarios("ARS", [scen1, scen2], status=LineupStatus.PROBABLE)

    # Expected attack delta = 0.7 * 0.0 + 0.3 * (-0.15) = -0.045
    assert math.isclose(impact.expected_attack_delta, -0.045, abs_tol=1e-3)
    # Expected defense delta = 0.7 * 0.0 + 0.3 * (-0.08) = -0.024
    assert math.isclose(impact.expected_defense_delta, -0.024, abs_tol=1e-3)
    assert impact.lineup_certainty_score == 0.82


# ==============================================================================
# 4. Tactical Matchup Interaction Features
# ==============================================================================

def test_tactical_matchup_interactions():
    engine = TacticalMatchupEngine()

    # Home team: High Pressing (0.85) + High Line (0.80) + Set Piece Threat (0.75)
    home_tactics = TeamTacticalProfile(
        team_id="LIV",
        pressing_intensity=0.85,
        buildup_directness=0.40,
        defensive_line_height=0.80,
        counter_attack_frequency=0.60,
        set_piece_attack_efficiency=0.75,
        set_piece_defense_vulnerability=0.30,
        flank_cross_propensity=0.65,
        aerial_duel_win_rate=0.60,
    )

    # Away team: Slow Short Buildup in back (0.25) + Fast Counters (0.85) + Set Piece Vulnerability (0.70)
    away_tactics = TeamTacticalProfile(
        team_id="AVL",
        pressing_intensity=0.45,
        buildup_directness=0.25,
        defensive_line_height=0.45,
        counter_attack_frequency=0.85,
        set_piece_attack_efficiency=0.40,
        set_piece_defense_vulnerability=0.70,
        flank_cross_propensity=0.40,
        aerial_duel_win_rate=0.45,
    )

    report = engine.analyze_matchup(home_tactics, away_tactics)

    # 1. Home high press (0.85) vs Away short buildup (0.25) -> high turnover edge for Home
    assert report.home_pressing_vs_away_buildup > 0.05
    # 2. Away fast counter (0.85) vs Home high line (0.80) -> high line danger for Home!
    assert report.high_line_vs_counter_exposure_home > 0.05
    # 3. Set piece mismatch favors Home (0.75 vs 0.70 vulnerability)
    assert report.set_piece_differential_home > 0.04

    # Intensity deltas must be within safe bounds [-0.35, 0.35]
    assert -0.35 <= report.net_home_intensity_delta <= 0.35
    assert -0.35 <= report.net_away_intensity_delta <= 0.35

    # Check that qualitative narratives are generated and tagged
    assert len(report.qualitative_narratives) >= 2
    assert all("[Qualitative]" in n for n in report.qualitative_narratives)


# ==============================================================================
# 5. Point-in-Time Snapshot Temporal Integrity (Zero Lookahead)
# ==============================================================================

def test_snapshot_generator_zero_lookahead():
    generator = FeatureSnapshotGenerator()

    cutoff = datetime(2026, 11, 20, 12, 0, tzinfo=timezone.utc)
    kickoff = datetime(2026, 11, 21, 15, 0, tzinfo=timezone.utc)

    # Include historical matches: 2 before cutoff, and 1 FUTURE match after cutoff
    past_match_1 = MatchHistoryEntry(
        match_date=cutoff - timedelta(days=5),
        actual_score_points=1.0,
        expected_score_points=0.5,
        goals_for=2,
        goals_against=0,
        is_home=True,
    )
    past_match_2 = MatchHistoryEntry(
        match_date=cutoff - timedelta(days=12),
        actual_score_points=0.5,
        expected_score_points=0.5,
        goals_for=1,
        goals_against=1,
        is_home=False,
    )
    future_match = MatchHistoryEntry(
        match_date=cutoff + timedelta(hours=6),  # STRICT FUTURE: should be purged!
        actual_score_points=1.0,
        expected_score_points=0.2,
        goals_for=5,
        goals_against=0,
        is_home=True,
    )

    snapshot = generator.generate_snapshot(
        fixture_id=uuid.uuid4(),
        home_team_id="ARS",
        away_team_id="CHE",
        kickoff_time=kickoff,
        data_cutoff_at=cutoff,
        home_history=[past_match_1, past_match_2, future_match],
        away_history=[past_match_1],
        observed_at=cutoff,
        effective_from=cutoff,
    )

    # Verify that future match was excluded: evaluated matches must be 2, not 3
    home_form_data = snapshot.features_payload["form"]["home"]
    assert home_form_data["matches_count"] == 2
    # Net goal diff should be (2-0) + (1-1) = 2, NOT including 5 from future match
    assert home_form_data["net_goal_difference"] == 2

    # Rest days should be calculated strictly from past_match_1 (5 days before cutoff)
    assert snapshot.home_rest_days >= 5


def test_snapshot_generator_temporal_violation_raises():
    generator = FeatureSnapshotGenerator()

    cutoff = datetime(2026, 11, 25, 12, 0, tzinfo=timezone.utc)
    effective_from = datetime(2026, 11, 20, 12, 0, tzinfo=timezone.utc)  # EARLIER than cutoff!

    with pytest.raises(ValueError, match="Temporal violation"):
        generator.generate_snapshot(
            fixture_id=uuid.uuid4(),
            home_team_id="MCI",
            away_team_id="MUN",
            kickoff_time=datetime(2026, 11, 26, 12, 0, tzinfo=timezone.utc),
            data_cutoff_at=cutoff,
            effective_from=effective_from,
        )


def test_predict_from_db_feature_snapshot():
    """Verifies predict_from_snapshot works directly on SQLAlchemy FeatureSnapshot DB model."""
    from football_engine.contracts.models import Fixture, League, Team, FixtureStatus
    from football_engine.db.models import FeatureSnapshot
    from football_engine.prediction.engine import FootballPredictionEngine

    snap = FeatureSnapshot(
        id=uuid.uuid4(),
        fixture_id=uuid.uuid4(),
        observed_at=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        effective_from=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        data_cutoff_at=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        home_elo=1650.0,
        away_elo=1550.0,
        home_attack=1.1,
        home_defense=0.9,
        away_attack=1.0,
        away_defense=1.1,
        home_rest_days=6,
        away_rest_days=7,
        lineup_status="PROBABLE",
        features_payload={
            "data_coverage_score": 0.88,
            "form": {"home": {"residual_mean": 0.15}, "away": {"residual_mean": -0.10}},
            "tactics": {"home_lambda_delta": 0.05, "away_lambda_delta": -0.02},
        },
    )

    fix = Fixture(
        id="fix-test-db",
        league=League(id="PL", name="Premier League", country="England", season=2026),
        home_team=Team(id="h1", name="Arsenal", short_name="ARS", country="England"),
        away_team=Team(id="a1", name="Chelsea", short_name="CHE", country="England"),
        kickoff_time=datetime(2026, 11, 28, 15, 0, tzinfo=timezone.utc),
        status=FixtureStatus.SCHEDULED,
    )

    engine = FootballPredictionEngine()
    result = engine.predict_from_snapshot(fix, snap)

    assert not result.is_abstain
    assert result.probabilities is not None
    prob_sum = result.probabilities.home_win + result.probabilities.draw + result.probabilities.away_win
    assert math.isclose(prob_sum, 1.0, abs_tol=1e-4)
    assert result.quality.data_coverage_score == 0.88
    assert result.quality.lineup_status == LineupStatus.PROBABLE


def test_predict_from_db_feature_snapshot_abstain():
    """Verifies low data coverage on DBFeatureSnapshot triggers explicit abstention."""
    from football_engine.contracts.models import Fixture, League, Team, FixtureStatus
    from football_engine.db.models import FeatureSnapshot
    from football_engine.prediction.engine import FootballPredictionEngine

    snap = FeatureSnapshot(
        id=uuid.uuid4(),
        fixture_id=uuid.uuid4(),
        observed_at=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        effective_from=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        data_cutoff_at=datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc),
        home_elo=1500.0,
        away_elo=1500.0,
        home_attack=1.0,
        home_defense=1.0,
        away_attack=1.0,
        away_defense=1.0,
        home_rest_days=7,
        away_rest_days=7,
        lineup_status="UNKNOWN",
        features_payload={"data_coverage_score": 0.35},
    )

    fix = Fixture(
        id="fix-test-abstain",
        league=League(id="PL", name="Premier League", country="England", season=2026),
        home_team=Team(id="h1", name="Arsenal", short_name="ARS", country="England"),
        away_team=Team(id="a1", name="Chelsea", short_name="CHE", country="England"),
        kickoff_time=datetime(2026, 11, 28, 15, 0, tzinfo=timezone.utc),
        status=FixtureStatus.SCHEDULED,
    )

    engine = FootballPredictionEngine()
    result = engine.predict_from_snapshot(fix, snap)

    assert result.is_abstain is True
    assert "below 0.50 threshold" in result.abstain_reason


def test_lineup_scenario_aggregation_skewed_weights():
    """Verifies that an unlikely 1% confirmed scenario does not hijack team certainty to 1.0."""
    engine = PlayerImpactEngine()
    dummy = PlayerProfile(player_id="p1", name="P1", position=PlayerPosition.MID)

    # 99% predicted, 1% confirmed
    scen_likely = LineupScenario(
        scenario_id="likely",
        status=LineupStatus.PREDICTED,
        probability_weight=0.99,
        starters=[dummy],
    )
    scen_rare = LineupScenario(
        scenario_id="rare",
        status=LineupStatus.CONFIRMED,
        probability_weight=0.01,
        starters=[dummy],
    )

    impact = engine.aggregate_scenarios("ARS", [scen_likely, scen_rare], status=LineupStatus.PREDICTED)

    # Certainty must be near 0.65 (weighted: 0.99*0.65 + 0.01*1.0 = 0.6535), NOT 1.0
    assert impact.lineup_certainty_score < 0.70
    assert impact.status == LineupStatus.PREDICTED


def test_cross_league_normalization_in_snapshot_generator():
    """Verifies that inter-league matches (e.g. FA Cup PL vs CHA) properly normalize team Elo ratings."""
    generator = FeatureSnapshotGenerator()
    cutoff = datetime(2026, 11, 20, 12, 0, tzinfo=timezone.utc)
    kickoff = datetime(2026, 11, 21, 15, 0, tzinfo=timezone.utc)

    # PL team (1700 baseline in PL) vs Championship team (1600 baseline in CHA)
    # Target league: PL (+140 offset)
    # PL team in PL: 1700 + 140 - 140 = 1700
    # CHA team in PL: 1600 + (-15) - 140 = 1445
    snapshot = generator.generate_snapshot(
        fixture_id=uuid.uuid4(),
        home_team_id="ARS",
        away_team_id="COV",
        kickoff_time=kickoff,
        data_cutoff_at=cutoff,
        league_id="PL",
        home_league_id="PL",
        away_league_id="CHA",
        base_home_elo=1700.0,
        base_away_elo=1600.0,
    )

    assert math.isclose(snapshot.home_elo, 1700.0, abs_tol=1e-2)
    assert math.isclose(snapshot.away_elo, 1445.0, abs_tol=1e-2)
    assert snapshot.features_payload["league"]["home_league_id"] == "PL"
    assert snapshot.features_payload["league"]["away_league_id"] == "CHA"


def test_time_weight_invalid_half_life_raises():
    """Guarantees calculate_time_weight raises ValueError on non-positive half-life."""
    with pytest.raises(ValueError, match="strictly positive"):
        calculate_time_weight(days_elapsed=10.0, half_life_days=0.0)
    with pytest.raises(ValueError, match="strictly positive"):
        calculate_time_weight(days_elapsed=10.0, half_life_days=-10.0)


def test_tactical_away_aerial_narrative():
    """Verifies that Away aerial mismatch generates qualitative narrative."""
    engine = TacticalMatchupEngine()
    home = TeamTacticalProfile(team_id="H", aerial_duel_win_rate=0.30)
    away = TeamTacticalProfile(team_id="A", flank_cross_propensity=0.85)

    report = engine.analyze_matchup(home, away)
    assert report.aerial_cross_mismatch_away > 0.03
    assert any("Away wide crosses" in n for n in report.qualitative_narratives)
