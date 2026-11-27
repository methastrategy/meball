"""Background ingestion and quantitative evaluation tasks."""

from __future__ import annotations
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from football_engine.contracts.models import (
    Fixture as ContractFixture,
    FixtureStatus,
    LineupStatus,
)
from football_engine.contracts.provider import FootballDataProvider
from football_engine.db.models import (
    Competition,
    FeatureSnapshot,
    Fixture as DBFixture,
    FixtureResult as DBFixtureResult,
    Prediction,
    PredictionEvaluation,
    ProviderEntityMap,
    Team,
)
from football_engine.evaluation.metrics import (
    calculate_log_loss,
    calculate_multiclass_brier_score,
    calculate_ranked_probability_score,
)
from football_engine.features.form import MatchHistoryEntry
from football_engine.features.player_impact import TeamLineupImpact
from football_engine.features.snapshot import (
    FeatureSnapshotGenerator,
    FeatureSnapshotRecord,
)
from football_engine.features.tactical import TeamTacticalProfile
from football_engine.prediction.engine import FootballPredictionEngine


async def poll_upcoming_fixtures_job(
    provider: FootballDataProvider,
    session: Session,
    start_date: Optional[date] = None,
    days_ahead: int = 7,
    provider_name: str = "api_football",
) -> Dict[str, int]:
    """
    Polls scheduled fixtures for the next `days_ahead` days from data provider.
    Idempotently syncs Competitions, Teams, Fixtures, and ProviderEntityMap into DB.
    """
    now_utc = datetime.now(timezone.utc)
    base_date = start_date or now_utc.date()

    polled_count = 0
    created_count = 0
    updated_count = 0

    for day_offset in range(days_ahead + 1):
        target_d = base_date + timedelta(days=day_offset)
        fixtures_list: List[ContractFixture] = await provider.get_fixtures(target_d)

        for cf in fixtures_list:
            polled_count += 1

            # 1. Resolve or create Competition
            comp_stmt = select(Competition).where(Competition.code == cf.league.id)
            comp = session.scalars(comp_stmt).first()
            if not comp:
                comp = Competition(
                    code=cf.league.id,
                    name=cf.league.name,
                    country=cf.league.country,
                    tier=cf.league.tier,
                )
                session.add(comp)
                session.flush()

            # 2. Resolve or create Teams
            home_stmt = select(Team).where(Team.canonical_name == cf.home_team.name)
            home_team = session.scalars(home_stmt).first()
            if not home_team:
                home_team = Team(
                    canonical_name=cf.home_team.name,
                    short_name=cf.home_team.short_name or cf.home_team.name[:3].upper(),
                    country=cf.home_team.country,
                    venue_name=cf.home_team.venue_name,
                    logo_url=cf.home_team.logo_url,
                )
                session.add(home_team)
                session.flush()

            away_stmt = select(Team).where(Team.canonical_name == cf.away_team.name)
            away_team = session.scalars(away_stmt).first()
            if not away_team:
                away_team = Team(
                    canonical_name=cf.away_team.name,
                    short_name=cf.away_team.short_name or cf.away_team.name[:3].upper(),
                    country=cf.away_team.country,
                    venue_name=cf.away_team.venue_name,
                    logo_url=cf.away_team.logo_url,
                )
                session.add(away_team)
                session.flush()

            # 3. Resolve Fixture by provider entity map or matching attributes
            map_stmt = select(ProviderEntityMap).where(
                ProviderEntityMap.provider_name == provider_name,
                ProviderEntityMap.entity_type == "fixture",
                ProviderEntityMap.provider_id == str(cf.id),
            )
            entity_map = session.scalars(map_stmt).first()

            db_fixture: Optional[DBFixture] = None
            if entity_map:
                db_fixture = session.get(DBFixture, entity_map.canonical_id)

            if not db_fixture:
                # Fallback matching by teams and kickoff
                k_utc = cf.kickoff_time if cf.kickoff_time.tzinfo else cf.kickoff_time.replace(tzinfo=timezone.utc)
                match_stmt = select(DBFixture).where(
                    DBFixture.home_team_id == home_team.id,
                    DBFixture.away_team_id == away_team.id,
                    DBFixture.kickoff_time == k_utc,
                )
                db_fixture = session.scalars(match_stmt).first()

            if db_fixture:
                # Update existing fixture status and kickoff
                k_utc = cf.kickoff_time if cf.kickoff_time.tzinfo else cf.kickoff_time.replace(tzinfo=timezone.utc)
                db_fixture.kickoff_time = k_utc
                db_fixture.status = cf.status.value
                db_fixture.venue_name = cf.venue or db_fixture.venue_name
                updated_count += 1
            else:
                k_utc = cf.kickoff_time if cf.kickoff_time.tzinfo else cf.kickoff_time.replace(tzinfo=timezone.utc)
                db_fixture = DBFixture(
                    competition_id=comp.id,
                    season=cf.league.season,
                    kickoff_time=k_utc,
                    status=cf.status.value,
                    home_team_id=home_team.id,
                    away_team_id=away_team.id,
                    venue_name=cf.venue or home_team.venue_name,
                )
                session.add(db_fixture)
                session.flush()

                # Register entity mapping
                new_map = ProviderEntityMap(
                    provider_name=provider_name,
                    entity_type="fixture",
                    provider_id=str(cf.id),
                    canonical_id=db_fixture.id,
                    observed_at=now_utc,
                )
                session.add(new_map)
                created_count += 1

    session.commit()
    return {
        "polled": polled_count,
        "created": created_count,
        "updated": updated_count,
    }


def _get_team_history_or_baseline(
    session: Session,
    team_id: uuid.UUID,
    cutoff: datetime,
) -> List[MatchHistoryEntry]:
    """Retrieves recent finished match history from DB, or seeds baseline priors if unobserved."""
    stmt = (
        select(DBFixture, DBFixtureResult)
        .join(DBFixtureResult, DBFixture.id == DBFixtureResult.fixture_id)
        .where(
            (DBFixture.home_team_id == team_id) | (DBFixture.away_team_id == team_id),
            DBFixture.kickoff_time <= cutoff,
            DBFixture.status == "FINISHED",
        )
        .order_by(DBFixture.kickoff_time.desc())
        .limit(10)
    )
    rows = session.execute(stmt).all()
    if rows:
        hist = []
        for fix, res in rows:
            is_home = (fix.home_team_id == team_id)
            gf = res.full_time_home_goals if is_home else res.full_time_away_goals
            ga = res.full_time_away_goals if is_home else res.full_time_home_goals
            pts = 1.0 if gf > ga else (0.5 if gf == ga else 0.0)
            hist.append(
                MatchHistoryEntry(
                    match_date=fix.kickoff_time,
                    actual_score_points=pts,
                    expected_score_points=0.50,
                    goals_for=gf,
                    goals_against=ga,
                    is_home=is_home,
                )
            )
        return hist

    # Fallback to calibrated baseline priors for new teams
    return [
        MatchHistoryEntry(
            match_date=cutoff - timedelta(days=7),
            actual_score_points=1.0,
            expected_score_points=0.55,
            goals_for=2,
            goals_against=1,
            is_home=True,
        ),
        MatchHistoryEntry(
            match_date=cutoff - timedelta(days=14),
            actual_score_points=0.5,
            expected_score_points=0.50,
            goals_for=1,
            goals_against=1,
            is_home=False,
        ),
        MatchHistoryEntry(
            match_date=cutoff - timedelta(days=21),
            actual_score_points=0.0,
            expected_score_points=0.50,
            goals_for=0,
            goals_against=1,
            is_home=True,
        ),
    ]


def generate_pre_match_snapshot_job(
    session: Session,
    fixture_id: uuid.UUID,
    horizon_name: str,
    data_cutoff_at: datetime,
    generator: Optional[FeatureSnapshotGenerator] = None,
    engine: Optional[FootballPredictionEngine] = None,
    home_history: Optional[List[MatchHistoryEntry]] = None,
    away_history: Optional[List[MatchHistoryEntry]] = None,
    home_lineup_impact: Optional[TeamLineupImpact] = None,
    away_lineup_impact: Optional[TeamLineupImpact] = None,
    home_tactics: Optional[TeamTacticalProfile] = None,
    away_tactics: Optional[TeamTacticalProfile] = None,
    lineup_status: Optional[LineupStatus] = None,
) -> Dict[str, Any]:
    """
    Generates an immutable FeatureSnapshot and matching Prediction for a fixture at a scheduled horizon
    (e.g. 'T-24h', 'T-6h', 'T-1h', 'CONFIRMED_LINEUP').
    Guarantees strict data cutoff and prevents future lookahead.
    """
    feature_gen = generator or FeatureSnapshotGenerator()
    pred_engine = engine or FootballPredictionEngine()

    db_fix = session.get(DBFixture, fixture_id)
    if not db_fix:
        raise ValueError(f"Fixture {fixture_id} not found in database")

    cutoff_utc = data_cutoff_at if data_cutoff_at.tzinfo else data_cutoff_at.replace(tzinfo=timezone.utc)
    now_utc = datetime.now(timezone.utc)

    # Check if a snapshot for this fixture, cutoff, and target kickoff already exists (idempotency check)
    existing_stmt = select(FeatureSnapshot).where(
        FeatureSnapshot.fixture_id == fixture_id,
        FeatureSnapshot.data_cutoff_at == cutoff_utc,
    )
    existing = session.scalars(existing_stmt).first()
    if existing:
        return {
            "snapshot_id": str(existing.id),
            "status": "ALREADY_EXISTS",
            "horizon": horizon_name,
        }

    # Generate point-in-time feature snapshot
    comp = session.get(Competition, db_fix.competition_id)
    comp_code = comp.code if comp else "PL"

    h_hist = home_history if home_history is not None else _get_team_history_or_baseline(session, db_fix.home_team_id, cutoff_utc)
    a_hist = away_history if away_history is not None else _get_team_history_or_baseline(session, db_fix.away_team_id, cutoff_utc)

    eff_from_utc = max(now_utc, cutoff_utc)

    resolved_lineup_status = lineup_status
    if resolved_lineup_status is None and horizon_name in ("CONFIRMED_LINEUP", "CONFIRMED_LINEUPS"):
        resolved_lineup_status = LineupStatus.CONFIRMED

    snapshot_record: FeatureSnapshotRecord = feature_gen.generate_snapshot(
        fixture_id=fixture_id,
        home_team_id=str(db_fix.home_team_id),
        away_team_id=str(db_fix.away_team_id),
        kickoff_time=db_fix.kickoff_time,
        data_cutoff_at=cutoff_utc,
        league_id=comp_code,
        home_history=h_hist,
        away_history=a_hist,
        home_lineup_impact=home_lineup_impact,
        away_lineup_impact=away_lineup_impact,
        home_tactics=home_tactics,
        away_tactics=away_tactics,
        lineup_status=resolved_lineup_status,
        observed_at=now_utc,
        effective_from=eff_from_utc,
    )

    # Tag horizon in payload for provenance
    snapshot_record.features_payload["horizon"] = horizon_name

    # Save snapshot model
    db_snapshot = snapshot_record.to_db_model()
    session.add(db_snapshot)
    session.flush()

    # Generate immutable quantitative prediction from snapshot
    from football_engine.contracts.models import Fixture as ContractFixture, League as ContractLeague, Team as ContractTeam

    c_fixture = ContractFixture(
        id=str(db_fix.id),
        league=ContractLeague(
            id=comp_code,
            name=comp.name if comp else "Premier League",
            country=comp.country if comp else "England",
            season=db_fix.season,
            tier=comp.tier if comp else 1,
        ),
        home_team=ContractTeam(
            id=str(db_fix.home_team_id),
            name="Home Team",
            short_name="HOM",
            country="Country",
        ),
        away_team=ContractTeam(
            id=str(db_fix.away_team_id),
            name="Away Team",
            short_name="AWY",
            country="Country",
        ),
        kickoff_time=db_fix.kickoff_time,
        status=FixtureStatus.SCHEDULED,
    )

    pred_result = pred_engine.predict_from_snapshot(
        fixture=c_fixture,
        snapshot=snapshot_record,
    )

    # Build DB Prediction
    db_prediction = Prediction(
        id=uuid.uuid4(),
        fixture_id=db_fix.id,
        feature_snapshot_id=db_snapshot.id,
        model_version=pred_result.model_version,
        prediction_type=pred_result.prediction_type,
        predicted_at=max(now_utc, cutoff_utc),
        data_cutoff_at=pred_result.data_cutoff_at,
        effective_from=eff_from_utc,
        home_win_prob=pred_result.probabilities.home_win if pred_result.probabilities else None,
        draw_prob=pred_result.probabilities.draw if pred_result.probabilities else None,
        away_win_prob=pred_result.probabilities.away_win if pred_result.probabilities else None,
        expected_home_goals=pred_result.expected_goals.home if pred_result.expected_goals else None,
        expected_away_goals=pred_result.expected_goals.away if pred_result.expected_goals else None,
        score_matrix={"top_scores": [s.model_dump() for s in pred_result.top_scores]} if not pred_result.is_abstain else None,
        data_quality_score=pred_result.quality.data_coverage_score,
        is_abstain=pred_result.is_abstain,
        abstain_reason=pred_result.abstain_reason,
    )
    session.add(db_prediction)
    session.commit()

    return {
        "snapshot_id": str(db_snapshot.id),
        "prediction_id": str(db_prediction.id),
        "status": "CREATED",
        "horizon": horizon_name,
    }


async def reconcile_final_results_job(
    provider: FootballDataProvider,
    session: Session,
    lookback_hours: int = 48,
    as_of_time: Optional[datetime] = None,
) -> Dict[str, int]:
    """
    Polls completed fixtures from provider, records finalized match results,
    and calculates post-match accuracy metrics (Brier, RPS, Log Loss) for all predictions.
    """
    now_utc = as_of_time or datetime.now(timezone.utc)
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)

    earliest_kickoff = now_utc - timedelta(hours=lookback_hours)

    # Find fixtures that kicked off and may need final reconciliation
    stmt = (
        select(DBFixture)
        .where(
            DBFixture.kickoff_time >= earliest_kickoff,
            DBFixture.kickoff_time <= now_utc,
        )
    )
    fixtures = session.scalars(stmt).all()

    fixtures_reconciled = 0
    predictions_evaluated = 0

    for fix in fixtures:
        # Check provider entity map to get provider fixture ID
        map_stmt = select(ProviderEntityMap).where(
            ProviderEntityMap.canonical_id == fix.id,
            ProviderEntityMap.entity_type == "fixture",
        )
        emap = session.scalars(map_stmt).first()
        provider_id = emap.provider_id if emap else str(fix.id)

        details = await provider.get_fixture_details(provider_id)
        if not details or not details.result or details.status != FixtureStatus.FINISHED:
            continue

        res = details.result

        # Upsert FixtureResult
        existing_res = session.get(DBFixtureResult, fix.id)
        if not existing_res:
            new_res = DBFixtureResult(
                fixture_id=fix.id,
                full_time_home_goals=res.home_goals,
                full_time_away_goals=res.away_goals,
                half_time_home_goals=res.half_time_home,
                half_time_away_goals=res.half_time_away,
                home_xg=res.home_xg,
                away_xg=res.away_xg,
                observed_at=now_utc,
                settled_at=now_utc,
            )
            session.add(new_res)
            fix.status = "FINISHED"
            session.flush()
            fixtures_reconciled += 1
        else:
            existing_res.full_time_home_goals = res.home_goals
            existing_res.full_time_away_goals = res.away_goals
            existing_res.half_time_home_goals = res.half_time_home
            existing_res.half_time_away_goals = res.half_time_away
            existing_res.home_xg = res.home_xg
            existing_res.away_xg = res.away_xg
            if fix.status != "FINISHED":
                fix.status = "FINISHED"
            session.flush()
            fixtures_reconciled += 1

        # Outcome: 0=Home Win, 1=Draw, 2=Away Win
        if res.home_goals > res.away_goals:
            actual_outcome = 0
        elif res.home_goals == res.away_goals:
            actual_outcome = 1
        else:
            actual_outcome = 2

        # Evaluate predictions
        preds_stmt = select(Prediction).where(
            Prediction.fixture_id == fix.id,
            Prediction.is_abstain.is_(False),
        )
        active_preds = session.scalars(preds_stmt).all()

        for pred in active_preds:
            # Check if evaluation already exists
            eval_stmt = select(PredictionEvaluation).where(
                PredictionEvaluation.prediction_id == pred.id
            )
            existing_eval = session.scalars(eval_stmt).first()
            if existing_eval:
                continue

            probs_tuple = [(pred.home_win_prob, pred.draw_prob, pred.away_win_prob)]
            outcomes_list = [actual_outcome]

            bs = calculate_multiclass_brier_score(probs_tuple, outcomes_list)
            rps = calculate_ranked_probability_score(probs_tuple, outcomes_list)
            ll = calculate_log_loss(probs_tuple, outcomes_list)

            # Check if highest predicted outcome matches actual
            pred_probs = [pred.home_win_prob, pred.draw_prob, pred.away_win_prob]
            predicted_winner = pred_probs.index(max(pred_probs))
            correct = (predicted_winner == actual_outcome)

            eval_record = PredictionEvaluation(
                prediction_id=pred.id,
                fixture_id=fix.id,
                brier_score=round(bs, 6),
                ranked_probability_score=round(rps, 6),
                log_loss=round(ll, 6),
                outcome_correct=correct,
                evaluated_at=now_utc,
            )
            session.add(eval_record)
            predictions_evaluated += 1

    session.commit()
    return {
        "fixtures_reconciled": fixtures_reconciled,
        "predictions_evaluated": predictions_evaluated,
    }
