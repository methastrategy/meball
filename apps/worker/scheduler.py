"""Worker task scheduler and lifecycle manager for automated ingestion and forecasting."""

from __future__ import annotations
import asyncio
from datetime import datetime, timedelta, timezone
import logging
from typing import Any, Callable, Dict, List, Optional
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from apps.worker.tasks import (
    generate_pre_match_snapshot_job,
    poll_upcoming_fixtures_job,
    reconcile_final_results_job,
)
from football_engine.contracts.models import LineupStatus
from football_engine.contracts.provider import FootballDataProvider
from football_engine.db.models import FeatureSnapshot, Fixture as DBFixture

logger = logging.getLogger("meball.worker.scheduler")


class WorkerScheduler:
    """
    Automated scheduler governing data ingestion cadence, multi-horizon pre-match snapshotting,
    and post-match result reconciliation.
    """

    HORIZONS = [
        ("T-24h", timedelta(hours=24)),
        ("T-6h", timedelta(hours=6)),
        ("T-1h", timedelta(hours=1)),
        ("CONFIRMED_LINEUP", timedelta(minutes=45)),
    ]

    def __init__(
        self,
        session_factory: Callable[[], Session],
        provider: FootballDataProvider,
        fixture_poll_interval_seconds: int = 3600,
        snapshot_check_interval_seconds: int = 900,
        reconciliation_interval_seconds: int = 900,
    ):
        self.session_factory = session_factory
        self.provider = provider
        self.fixture_poll_interval = timedelta(seconds=fixture_poll_interval_seconds)
        self.snapshot_check_interval = timedelta(seconds=snapshot_check_interval_seconds)
        self.reconciliation_interval = timedelta(seconds=reconciliation_interval_seconds)

        self.last_poll_time: Optional[datetime] = None
        self.last_snapshot_check_time: Optional[datetime] = None
        self.last_reconciliation_time: Optional[datetime] = None
        self._is_running = False

    async def execute_due_tasks(self, as_of_time: Optional[datetime] = None) -> Dict[str, Any]:
        """
        Executes all jobs that are due according to the scheduler cadence.
        Deterministic and safe for both cron invocations and unit testing.
        """
        now = as_of_time or datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)

        results: Dict[str, Any] = {
            "timestamp": now.isoformat(),
            "fixture_polling": None,
            "snapshots_generated": [],
            "reconciliation": None,
        }

        # 1. Upcoming Fixtures Ingestion
        if not self.last_poll_time or (now - self.last_poll_time) >= self.fixture_poll_interval:
            with self.session_factory() as session:
                poll_res = await poll_upcoming_fixtures_job(
                    provider=self.provider,
                    session=session,
                    start_date=now.date(),
                    days_ahead=7,
                )
                self.last_poll_time = now
                results["fixture_polling"] = poll_res

        # 2. Pre-match Feature Snapshots (T-24h, T-6h, T-1h)
        if not self.last_snapshot_check_time or (now - self.last_snapshot_check_time) >= self.snapshot_check_interval:
            with self.session_factory() as session:
                snapshots_res = await self._check_and_trigger_pre_match_snapshots(session, now)
                self.last_snapshot_check_time = now
                results["snapshots_generated"] = snapshots_res

        # 3. Post-match Result Reconciliation & Accuracy Evaluations
        if not self.last_reconciliation_time or (now - self.last_reconciliation_time) >= self.reconciliation_interval:
            with self.session_factory() as session:
                rec_res = await reconcile_final_results_job(
                    provider=self.provider,
                    session=session,
                    lookback_hours=48,
                    as_of_time=now,
                )
                self.last_reconciliation_time = now
                results["reconciliation"] = rec_res

        return results

    async def _check_and_trigger_pre_match_snapshots(
        self,
        session: Session,
        current_time: datetime,
    ) -> List[Dict[str, Any]]:
        """
        Scans upcoming scheduled fixtures and generates snapshots when horizon windows are reached.
        """
        # Look ahead up to 25 hours for scheduled fixtures
        horizon_window_end = current_time + timedelta(hours=25)
        stmt = (
            select(DBFixture)
            .where(
                DBFixture.status == "SCHEDULED",
                DBFixture.kickoff_time > current_time,
                DBFixture.kickoff_time <= horizon_window_end,
            )
        )
        upcoming_fixtures = session.scalars(stmt).all()
        generated = []

        for fix in upcoming_fixtures:
            fix_kickoff = fix.kickoff_time if fix.kickoff_time.tzinfo else fix.kickoff_time.replace(tzinfo=timezone.utc)
            time_to_kickoff = fix_kickoff - current_time

            for horizon_name, horizon_delta in self.HORIZONS:
                # If match is within the horizon window (e.g. time_to_kickoff <= 24h for T-24h)
                if time_to_kickoff <= horizon_delta:
                    # Check if snapshot for this horizon already generated for the current target kickoff
                    snap_stmt = select(FeatureSnapshot).where(
                        FeatureSnapshot.fixture_id == fix.id
                    )
                    existing_snaps = session.scalars(snap_stmt).all()
                    
                    # Mark snapshots from previous rescheduled kickoffs as superseded
                    stale_modified = False
                    for s in existing_snaps:
                        recorded_kickoff = s.features_payload.get("target_kickoff")
                        if recorded_kickoff and recorded_kickoff != fix_kickoff.isoformat():
                            payload_copy = dict(s.features_payload)
                            payload_copy["is_superseded"] = True
                            s.features_payload = payload_copy
                            flag_modified(s, "features_payload")
                            stale_modified = True
                    if stale_modified:
                        session.commit()

                    already_has_horizon = any(
                        s.features_payload.get("horizon") == horizon_name
                        and s.features_payload.get("target_kickoff") == fix_kickoff.isoformat()
                        for s in existing_snaps
                        if not s.features_payload.get("is_superseded", False)
                    )

                    if not already_has_horizon:
                        cutoff = min(current_time, fix_kickoff - horizon_delta)
                        if cutoff > current_time:
                            cutoff = current_time

                        lineup_flag = LineupStatus.CONFIRMED if horizon_name == "CONFIRMED_LINEUP" else None

                        snap_res = generate_pre_match_snapshot_job(
                            session=session,
                            fixture_id=fix.id,
                            horizon_name=horizon_name,
                            data_cutoff_at=cutoff,
                            lineup_status=lineup_flag,
                        )
                        generated.append({
                            "fixture_id": str(fix.id),
                            "horizon": horizon_name,
                            "result": snap_res,
                        })

        return generated

    async def start(
        self,
        stop_event: Optional[asyncio.Event] = None,
        tick_interval_seconds: float = 5.0,
    ) -> None:
        """
        Starts the continuous scheduling background loop until stop_event is set.
        """
        self._is_running = True
        logger.info("WorkerScheduler started")
        while self._is_running:
            if stop_event and stop_event.is_set():
                break
            try:
                await self.execute_due_tasks()
            except Exception as e:
                logger.error(f"Error during scheduled execution tick: {e}", exc_info=True)
            await asyncio.sleep(tick_interval_seconds)
        self._is_running = False
        logger.info("WorkerScheduler stopped")

    def stop(self) -> None:
        """Signals scheduler loop to stop."""
        self._is_running = False
