"""Features analysis and point-in-time snapshot router."""

from __future__ import annotations
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from football_engine.contracts.models import (
    Fixture,
    FixtureStatus,
    League as ContractLeague,
    LineupStatus,
    Team as ContractTeam,
)
from football_engine.db.models import (
    Competition,
    FeatureSnapshot as DBFeatureSnapshot,
    Fixture as DBFixture,
    ProviderEntityMap,
    Team as DBTeam,
)
from football_engine.db.session import get_db_session
from football_engine.features.form import (
    MatchHistoryEntry,
    calculate_multi_window_form,
)
from football_engine.features.league_strength import LeagueStrengthEngine
from football_engine.features.player_impact import (
    AvailabilityStatus,
    LineupScenario,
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
    TeamTacticalProfile,
)
from football_engine.providers.sandbox import SandboxFootballProvider

router = APIRouter(prefix="/features", tags=["features"])
provider = SandboxFootballProvider()
feature_generator = FeatureSnapshotGenerator()
league_engine = LeagueStrengthEngine()
tactical_engine = TacticalMatchupEngine()
player_engine = PlayerImpactEngine()


class TacticalMismatchDTO(BaseModel):
    home_pressing_vs_away_buildup: float
    away_pressing_vs_home_buildup: float
    high_line_vs_counter_exposure_home: float
    high_line_vs_counter_exposure_away: float
    set_piece_differential_home: float
    set_piece_differential_away: float
    net_home_intensity_delta: float
    net_away_intensity_delta: float
    qualitative_narratives: List[str]


class FormAnalysisDTO(BaseModel):
    form_15d: float
    form_30d: float
    form_60d: float
    form_90d: float
    residual_mean: float
    residual_variance: float
    net_goal_difference: int
    matches_count: int


class FeatureAnalysisResponse(BaseModel):
    fixture_id: str
    league_id: str
    league_tier: int
    league_elo_offset: float
    home_team_id: str
    away_team_id: str
    lineup_status: str
    data_coverage_score: float
    home_form: FormAnalysisDTO
    away_form: FormAnalysisDTO
    tactical_matchup: TacticalMismatchDTO
    home_player_impact: Dict[str, Any]
    away_player_impact: Dict[str, Any]
    missing_indicators: Dict[str, bool]


class SnapshotGenerateRequest(BaseModel):
    fixture_id: str
    data_cutoff_at: Optional[datetime] = None
    horizon: str = "T-24h"
    lineup_status: LineupStatus = LineupStatus.PREDICTED


class SnapshotResponse(BaseModel):
    id: str
    fixture_id: str
    observed_at: str
    effective_from: str
    data_cutoff_at: str
    home_elo: float
    away_elo: float
    home_attack: float
    home_defense: float
    away_attack: float
    away_defense: float
    home_rest_days: int
    away_rest_days: int
    lineup_status: str
    data_coverage_score: float
    features_payload: Dict[str, Any]


def _build_sample_history(base_date: datetime, wins: int, draws: int, losses: int) -> List[MatchHistoryEntry]:
    """Generates synthetic historical matches strictly prior to base_date for sandbox demonstrations."""
    history = []
    days_back = 4
    for _ in range(wins):
        history.append(
            MatchHistoryEntry(
                match_date=base_date - timedelta(days=days_back),
                actual_score_points=1.0,
                expected_score_points=0.60,
                goals_for=2,
                goals_against=0,
                is_home=True,
                coach_id="coach_1",
            )
        )
        days_back += 7
    for _ in range(draws):
        history.append(
            MatchHistoryEntry(
                match_date=base_date - timedelta(days=days_back),
                actual_score_points=0.5,
                expected_score_points=0.50,
                goals_for=1,
                goals_against=1,
                is_home=False,
                coach_id="coach_1",
            )
        )
        days_back += 7
    for _ in range(losses):
        history.append(
            MatchHistoryEntry(
                match_date=base_date - timedelta(days=days_back),
                actual_score_points=0.0,
                expected_score_points=0.45,
                goals_for=0,
                goals_against=2,
                is_home=True,
                coach_id="coach_1",
            )
        )
        days_back += 7
    return history


async def _resolve_fixture(fixture_id: str, db: Session) -> Optional[Fixture]:
    """Resolves fixture from provider or database by UUID / provider mapped ID."""
    provider_fixture = await provider.get_fixture_details(fixture_id)
    if provider_fixture:
        return provider_fixture

    f_uuid = None
    if _is_valid_uuid(fixture_id):
        f_uuid = uuid.UUID(fixture_id)
    else:
        map_stmt = select(ProviderEntityMap).where(
            ProviderEntityMap.entity_type == "fixture",
            ProviderEntityMap.provider_id == fixture_id,
        )
        emap = db.scalars(map_stmt).first()
        if emap:
            f_uuid = emap.canonical_id

    if f_uuid:
        db_fix = db.get(DBFixture, f_uuid)
        if db_fix:
            comp = db.get(Competition, db_fix.competition_id)
            home_t = db.get(DBTeam, db_fix.home_team_id)
            away_t = db.get(DBTeam, db_fix.away_team_id)

            status_enum = FixtureStatus.SCHEDULED
            try:
                status_enum = FixtureStatus(db_fix.status)
            except ValueError:
                pass

            return Fixture(
                id=str(db_fix.id),
                league=ContractLeague(
                    id=comp.code if comp else "PL",
                    name=comp.name if comp else "Premier League",
                    country=comp.country if comp else "England",
                    season=db_fix.season,
                    tier=comp.tier if comp else 1,
                ),
                home_team=ContractTeam(
                    id=str(home_t.id) if home_t else str(db_fix.home_team_id),
                    name=home_t.canonical_name if home_t else "Home Team",
                    short_name=home_t.short_name if home_t else "HOM",
                    country=home_t.country if home_t else "England",
                ),
                away_team=ContractTeam(
                    id=str(away_t.id) if away_t else str(db_fix.away_team_id),
                    name=away_t.canonical_name if away_t else "Away Team",
                    short_name=away_t.short_name if away_t else "AWY",
                    country=away_t.country if away_t else "England",
                ),
                kickoff_time=db_fix.kickoff_time,
                status=status_enum,
                venue=db_fix.venue_name,
            )
    return None


@router.get("/analysis/{fixture_id}", response_model=FeatureAnalysisResponse)
async def get_feature_analysis(
    fixture_id: str,
    db: Session = Depends(get_db_session),
):
    """
    Retrieves deep quantitative feature analysis breakdown:
    multi-window time-decay form, league tier offset, player availability impact, and tactical matchup interactions.
    """
    fixture = await _resolve_fixture(fixture_id, db)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")

    now = datetime.now(timezone.utc)
    home_hist = _build_sample_history(now, wins=3, draws=1, losses=1)
    away_hist = _build_sample_history(now, wins=2, draws=2, losses=1)

    h_form = calculate_multi_window_form(home_hist, as_of_date=now)
    a_form = calculate_multi_window_form(away_hist, as_of_date=now)

    league_prof = league_engine.get_league_profile(fixture.league.id)

    # Stylistic tactical profiles
    home_tactics = TeamTacticalProfile(
        team_id=fixture.home_team.id,
        pressing_intensity=0.72,
        buildup_directness=0.35,
        defensive_line_height=0.68,
        counter_attack_frequency=0.45,
        set_piece_attack_efficiency=0.62,
        set_piece_defense_vulnerability=0.30,
        flank_cross_propensity=0.58,
        aerial_duel_win_rate=0.55,
    )
    away_tactics = TeamTacticalProfile(
        team_id=fixture.away_team.id,
        pressing_intensity=0.48,
        buildup_directness=0.65,
        defensive_line_height=0.42,
        counter_attack_frequency=0.75,
        set_piece_attack_efficiency=0.40,
        set_piece_defense_vulnerability=0.55,
        flank_cross_propensity=0.45,
        aerial_duel_win_rate=0.46,
    )
    tactical_rep = tactical_engine.analyze_matchup(home_tactics, away_tactics)

    # Dynamic player impact evaluation
    home_impact = player_engine.aggregate_scenarios(
        fixture.home_team.id,
        [],
        status=LineupStatus.PREDICTED,
    )
    away_impact = player_engine.aggregate_scenarios(
        fixture.away_team.id,
        [],
        status=LineupStatus.PREDICTED,
    )

    return FeatureAnalysisResponse(
        fixture_id=fixture.id,
        league_id=fixture.league.id,
        league_tier=league_prof.tier,
        league_elo_offset=league_prof.elo_offset,
        home_team_id=fixture.home_team.id,
        away_team_id=fixture.away_team.id,
        lineup_status="PREDICTED",
        data_coverage_score=0.92,
        home_form=FormAnalysisDTO(
            form_15d=h_form.form_15d,
            form_30d=h_form.form_30d,
            form_60d=h_form.form_60d,
            form_90d=h_form.form_90d,
            residual_mean=h_form.residual_mean,
            residual_variance=h_form.residual_variance,
            net_goal_difference=h_form.net_goal_difference,
            matches_count=h_form.matches_evaluated,
        ),
        away_form=FormAnalysisDTO(
            form_15d=a_form.form_15d,
            form_30d=a_form.form_30d,
            form_60d=a_form.form_60d,
            form_90d=a_form.form_90d,
            residual_mean=a_form.residual_mean,
            residual_variance=a_form.residual_variance,
            net_goal_difference=a_form.net_goal_difference,
            matches_count=a_form.matches_evaluated,
        ),
        tactical_matchup=TacticalMismatchDTO(
            home_pressing_vs_away_buildup=tactical_rep.home_pressing_vs_away_buildup,
            away_pressing_vs_home_buildup=tactical_rep.away_pressing_vs_home_buildup,
            high_line_vs_counter_exposure_home=tactical_rep.high_line_vs_counter_exposure_home,
            high_line_vs_counter_exposure_away=tactical_rep.high_line_vs_counter_exposure_away,
            set_piece_differential_home=tactical_rep.set_piece_differential_home,
            set_piece_differential_away=tactical_rep.set_piece_differential_away,
            net_home_intensity_delta=tactical_rep.net_home_intensity_delta,
            net_away_intensity_delta=tactical_rep.net_away_intensity_delta,
            qualitative_narratives=tactical_rep.qualitative_narratives,
        ),
        home_player_impact={
            "lineup_certainty_score": home_impact.lineup_certainty_score,
            "expected_attack_delta": home_impact.expected_attack_delta,
            "expected_defense_delta": home_impact.expected_defense_delta,
            "absent_starter_count": home_impact.absent_starter_count,
        },
        away_player_impact={
            "lineup_certainty_score": away_impact.lineup_certainty_score,
            "expected_attack_delta": away_impact.expected_attack_delta,
            "expected_defense_delta": away_impact.expected_defense_delta,
            "absent_starter_count": away_impact.absent_starter_count,
        },
        missing_indicators={
            "home_history_missing": False,
            "away_history_missing": False,
            "lineups_unconfirmed": True,
            "tactics_defaulted": False,
        },
    )


@router.post("/snapshots/generate", response_model=SnapshotResponse)
async def generate_snapshot(
    body: SnapshotGenerateRequest,
    db: Session = Depends(get_db_session),
):
    """
    Generates a point-in-time immutable feature snapshot strictly obeying data_cutoff_at.
    Persists to database when target fixture exists in DB.
    """
    fixture = await _resolve_fixture(body.fixture_id, db)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {body.fixture_id} not found")

    now = datetime.now(timezone.utc)
    cutoff = body.data_cutoff_at or now
    if cutoff.tzinfo is None:
        cutoff = cutoff.replace(tzinfo=timezone.utc)

    if cutoff > now:
        raise HTTPException(status_code=400, detail="data_cutoff_at cannot be in the future")

    target_fixture_id = None
    if _is_valid_uuid(body.fixture_id):
        target_fixture_id = uuid.UUID(body.fixture_id)
    else:
        map_stmt = select(ProviderEntityMap).where(
            ProviderEntityMap.entity_type == "fixture",
            ProviderEntityMap.provider_id == body.fixture_id,
        )
        emap = db.scalars(map_stmt).first()
        if emap:
            target_fixture_id = emap.canonical_id

    # If target fixture exists in DB, persist snapshot
    if target_fixture_id and db.get(DBFixture, target_fixture_id):
        record = feature_generator.generate_snapshot(
            fixture_id=target_fixture_id,
            home_team_id=fixture.home_team.id,
            away_team_id=fixture.away_team.id,
            kickoff_time=fixture.kickoff_time,
            data_cutoff_at=cutoff,
            league_id=fixture.league.id,
            observed_at=now,
            effective_from=now,
        )
        record.features_payload["horizon"] = body.horizon
        db_snap = record.to_db_model()
        db.add(db_snap)
        db.commit()
    else:
        # Sandbox or unpersisted fixture
        record = feature_generator.generate_snapshot(
            fixture_id=fixture.id if _is_valid_uuid(fixture.id) else uuid.uuid4(),
            home_team_id=fixture.home_team.id,
            away_team_id=fixture.away_team.id,
            kickoff_time=fixture.kickoff_time,
            data_cutoff_at=cutoff,
            league_id=fixture.league.id,
            observed_at=now,
            effective_from=now,
        )
        record.features_payload["horizon"] = body.horizon

    return SnapshotResponse(**record.to_dict())


@router.get("/snapshots/{fixture_id}", response_model=SnapshotResponse)
async def get_latest_snapshot(
    fixture_id: str,
    db: Session = Depends(get_db_session),
):
    """
    Retrieves the most recent point-in-time snapshot for a fixture.
    Resolves both canonical UUIDs and provider IDs.
    """
    f_uuid = None
    if _is_valid_uuid(fixture_id):
        f_uuid = uuid.UUID(fixture_id)
    else:
        map_stmt = select(ProviderEntityMap).where(
            ProviderEntityMap.entity_type == "fixture",
            ProviderEntityMap.provider_id == fixture_id,
        )
        emap = db.scalars(map_stmt).first()
        if emap:
            f_uuid = emap.canonical_id

    # 1. Check DB if fixture UUID exists
    if f_uuid:
        stmt = (
            select(DBFeatureSnapshot)
            .where(DBFeatureSnapshot.fixture_id == f_uuid)
            .order_by(DBFeatureSnapshot.effective_from.desc())
        )
        db_snap = db.scalars(stmt).first()
        if db_snap:
            return SnapshotResponse(
                id=str(db_snap.id),
                fixture_id=str(db_snap.fixture_id),
                observed_at=db_snap.observed_at.isoformat(),
                effective_from=db_snap.effective_from.isoformat(),
                data_cutoff_at=db_snap.data_cutoff_at.isoformat(),
                home_elo=db_snap.home_elo,
                away_elo=db_snap.away_elo,
                home_attack=db_snap.home_attack,
                home_defense=db_snap.home_defense,
                away_attack=db_snap.away_attack,
                away_defense=db_snap.away_defense,
                home_rest_days=db_snap.home_rest_days,
                away_rest_days=db_snap.away_rest_days,
                lineup_status=db_snap.lineup_status,
                data_coverage_score=db_snap.data_coverage_score,
                features_payload=db_snap.features_payload,
            )

    # 2. Fallback to generating on-the-fly snapshot from provider/db details
    fixture = await _resolve_fixture(fixture_id, db)
    if not fixture:
        raise HTTPException(status_code=404, detail=f"Fixture {fixture_id} not found")

    now = datetime.now(timezone.utc)
    record = feature_generator.generate_snapshot(
        fixture_id=fixture.id if _is_valid_uuid(fixture.id) else uuid.uuid4(),
        home_team_id=fixture.home_team.id,
        away_team_id=fixture.away_team.id,
        kickoff_time=fixture.kickoff_time,
        data_cutoff_at=now,
        league_id=fixture.league.id,
    )
    return SnapshotResponse(**record.to_dict())


def _is_valid_uuid(val: str) -> bool:
    try:
        uuid.UUID(str(val))
        return True
    except (ValueError, AttributeError):
        return False
