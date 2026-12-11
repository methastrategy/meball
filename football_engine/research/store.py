"""DuckDB read-only query layer over immutable Parquet research snapshots."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import duckdb

from football_engine.research.contracts import (
    CanonicalFixture,
    CanonicalTeam,
    FixtureRevision,
    IssuanceMode,
    PreMatchOddsSnapshot,
    QuarantineRecord,
    ResultRevision,
    SourceManifest,
)


def _to_utc(dt: datetime | str) -> datetime:
    if isinstance(dt, str):
        cleaned = dt.strip()
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        parsed = datetime.fromisoformat(cleaned)
    else:
        parsed = dt
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


class ResearchStore:
    """Read-only DuckDB query interface over Parquet files in data/research/<dataset_version>/."""

    def __init__(self, dataset_version: str, research_root: str | Path = "data/research") -> None:
        self.dataset_version = dataset_version
        self.dataset_dir = Path(research_root) / dataset_version
        if not self.dataset_dir.exists():
            raise FileNotFoundError(f"Research dataset directory not found: {self.dataset_dir}")

        self.teams_path = self.dataset_dir / "teams.parquet"
        self.fixtures_path = self.dataset_dir / "fixtures.parquet"
        self.fixture_revisions_path = self.dataset_dir / "fixture_revisions.parquet"
        self.result_revisions_path = self.dataset_dir / "result_revisions.parquet"
        self.odds_path = self.dataset_dir / "pre_match_odds.parquet"
        self.quarantine_path = self.dataset_dir / "quarantine.parquet"
        self.manifest_path = self.dataset_dir / "manifest.json"

    def _connect(self) -> duckdb.DuckDBPyConnection:
        return duckdb.connect(database=":memory:")

    def load_manifest(self) -> SourceManifest:
        if not self.manifest_path.exists():
            raise FileNotFoundError(f"manifest.json not found in {self.dataset_dir}")
        return SourceManifest.model_validate_json(self.manifest_path.read_text(encoding="utf-8"))

    def input_manifest_hash(self) -> str:
        h = hashlib.sha256()
        for fname in [
            "manifest.json",
            "teams.parquet",
            "fixtures.parquet",
            "fixture_revisions.parquet",
            "result_revisions.parquet",
        ]:
            fpath = self.dataset_dir / fname
            if fpath.exists():
                h.update(fname.encode("utf-8"))
                with fpath.open("rb") as f:
                    for chunk in iter(lambda: f.read(65536), b""):
                        h.update(chunk)
        return h.hexdigest()

    def list_teams(self) -> List[CanonicalTeam]:
        with self._connect() as con:
            rows = con.execute(
                "SELECT team_id, canonical_name, competition_code, provider_id, source_id, aliases "
                "FROM read_parquet(?) ORDER BY competition_code, canonical_name",
                [str(self.teams_path)],
            ).fetchall()
        return [
            CanonicalTeam(
                team_id=r[0],
                canonical_name=r[1],
                competition_code=r[2],
                provider_id=r[3],
                source_id=r[4],
                aliases=list(r[5] or []),
            )
            for r in rows
        ]

    def list_fixtures(
        self,
        season: Optional[str] = None,
        competition_code: Optional[str] = None,
    ) -> List[CanonicalFixture]:
        clauses: List[str] = []
        params: List[str] = [str(self.fixtures_path)]
        if season is not None:
            clauses.append("season = ?")
            params.append(season)
        if competition_code is not None:
            clauses.append("competition_code = ?")
            params.append(competition_code)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = (
            "SELECT fixture_id, provider_fixture_id, source_id, competition_code, season, "
            "matchday, home_team_id, away_team_id, home_team_name, away_team_name, "
            "is_neutral_venue, created_at "
            f"FROM read_parquet(?) {where_sql} ORDER BY created_at, fixture_id"
        )
        with self._connect() as con:
            rows = con.execute(sql, params).fetchall()
        return [
            CanonicalFixture(
                fixture_id=r[0],
                provider_fixture_id=r[1],
                source_id=r[2],
                competition_code=r[3],
                season=r[4],
                matchday=int(r[5]),
                home_team_id=r[6],
                away_team_id=r[7],
                home_team_name=r[8],
                away_team_name=r[9],
                is_neutral_venue=bool(r[10]),
                created_at=_to_utc(r[11]),
            )
            for r in rows
        ]

    def list_quarantine(self) -> List[QuarantineRecord]:
        with self._connect() as con:
            rows = con.execute(
                "SELECT quarantine_id, source_id, raw_identifier, entity_kind, reason_code, detail, observed_at "
                "FROM read_parquet(?) ORDER BY observed_at, quarantine_id",
                [str(self.quarantine_path)],
            ).fetchall()
        return [
            QuarantineRecord(
                quarantine_id=r[0],
                source_id=r[1],
                raw_identifier=r[2],
                entity_kind=r[3],
                reason_code=r[4],
                detail=r[5],
                observed_at=_to_utc(r[6]),
            )
            for r in rows
        ]

    def as_of_fixture_revision(self, fixture_id: str, cutoff_utc: datetime) -> Optional[FixtureRevision]:
        cutoff = _to_utc(cutoff_utc).isoformat()
        with self._connect() as con:
            row = con.execute(
                "SELECT revision_id, fixture_id, kickoff_utc, status, venue, is_neutral_venue, "
                "observed_at, effective_from, revision_seq, reason "
                "FROM read_parquet(?) "
                "WHERE fixture_id = ? AND CAST(observed_at AS TIMESTAMPTZ) <= CAST(? AS TIMESTAMPTZ) "
                "ORDER BY CAST(observed_at AS TIMESTAMPTZ) DESC, revision_seq DESC LIMIT 1",
                [str(self.fixture_revisions_path), fixture_id, cutoff],
            ).fetchone()
        if row is None:
            return None
        return FixtureRevision(
            revision_id=row[0],
            fixture_id=row[1],
            kickoff_utc=_to_utc(row[2]),
            status=row[3],
            venue=row[4],
            is_neutral_venue=bool(row[5]),
            observed_at=_to_utc(row[6]),
            effective_from=_to_utc(row[7]),
            revision_seq=int(row[8]),
            reason=row[9],
        )

    def as_of_fixture_revisions(self, cutoff_utc: datetime) -> Dict[str, FixtureRevision]:
        cutoff = _to_utc(cutoff_utc).isoformat()
        with self._connect() as con:
            rows = con.execute(
                "SELECT revision_id, fixture_id, kickoff_utc, status, venue, is_neutral_venue, "
                "observed_at, effective_from, revision_seq, reason "
                "FROM ("
                "  SELECT *, ROW_NUMBER() OVER ("
                "    PARTITION BY fixture_id ORDER BY CAST(observed_at AS TIMESTAMPTZ) DESC, revision_seq DESC"
                "  ) AS rn "
                "  FROM read_parquet(?) "
                "  WHERE CAST(observed_at AS TIMESTAMPTZ) <= CAST(? AS TIMESTAMPTZ)"
                ") t WHERE rn = 1",
                [str(self.fixture_revisions_path), cutoff],
            ).fetchall()
        result: Dict[str, FixtureRevision] = {}
        for row in rows:
            rev = FixtureRevision(
                revision_id=row[0],
                fixture_id=row[1],
                kickoff_utc=_to_utc(row[2]),
                status=row[3],
                venue=row[4],
                is_neutral_venue=bool(row[5]),
                observed_at=_to_utc(row[6]),
                effective_from=_to_utc(row[7]),
                revision_seq=int(row[8]),
                reason=row[9],
            )
            result[rev.fixture_id] = rev
        return result

    def as_of_results(
        self,
        cutoff_utc: datetime,
        mode: IssuanceMode = "HISTORICAL_REPLAY",
    ) -> List[ResultRevision]:
        """Return latest observed result per fixture with observed_at <= cutoff_utc."""
        _ = mode  # Both ISSUED and HISTORICAL_REPLAY strictly enforce observed_at <= cutoff_utc
        cutoff = _to_utc(cutoff_utc).isoformat()
        with self._connect() as con:
            cols_info = con.execute(
                "DESCRIBE SELECT * FROM read_parquet(?)", [str(self.result_revisions_path)]
            ).fetchall()
            col_names = {c[0] for c in cols_info}
            has_shots = {"home_shots", "away_shots", "home_sot", "away_sot"}.issubset(col_names)
            shot_cols = (
                "home_shots, away_shots, home_sot, away_sot, "
                if has_shots
                else "NULL AS home_shots, NULL AS away_shots, NULL AS home_sot, NULL AS away_sot, "
            )
            rows = con.execute(
                f"SELECT revision_id, fixture_id, home_goals, away_goals, {shot_cols}observed_at, "
                "effective_from, revision_seq, is_regulation_time, reason "
                "FROM ("
                "  SELECT *, ROW_NUMBER() OVER ("
                "    PARTITION BY fixture_id ORDER BY CAST(observed_at AS TIMESTAMPTZ) DESC, revision_seq DESC"
                "  ) AS rn "
                "  FROM read_parquet(?) "
                "  WHERE CAST(observed_at AS TIMESTAMPTZ) <= CAST(? AS TIMESTAMPTZ)"
                ") t WHERE rn = 1 ORDER BY CAST(observed_at AS TIMESTAMPTZ) ASC, fixture_id ASC",
                [str(self.result_revisions_path), cutoff],
            ).fetchall()
        return [
            ResultRevision(
                revision_id=r[0],
                fixture_id=r[1],
                home_goals=int(r[2]),
                away_goals=int(r[3]),
                home_shots=int(r[4]) if r[4] is not None else None,
                away_shots=int(r[5]) if r[5] is not None else None,
                home_sot=int(r[6]) if r[6] is not None else None,
                away_sot=int(r[7]) if r[7] is not None else None,
                observed_at=_to_utc(r[8]),
                effective_from=_to_utc(r[9]),
                revision_seq=int(r[10]),
                is_regulation_time=bool(r[11]),
                reason=r[12],
            )
            for r in rows
        ]

    def list_pre_match_odds(self) -> Dict[str, PreMatchOddsSnapshot]:
        """Return pre-match odds snapshots keyed by fixture_id (empty if unavailable)."""
        if not self.odds_path.exists():
            return {}
        with self._connect() as con:
            columns = {row[0] for row in con.execute(
                "DESCRIBE SELECT * FROM read_parquet(?)", [str(self.odds_path)]
            ).fetchall()}
            observed = "observed_at" if "observed_at" in columns else "NULL"
            effective = "effective_from" if "effective_from" in columns else "NULL"
            rows = con.execute(
                "SELECT fixture_id, source_book, odds_home, odds_draw, odds_away, "
                "ah_line, ah_home_odds, ah_away_odds, over_2_5_odds, under_2_5_odds, "
                f"closing_home, closing_draw, closing_away, {observed}, {effective} "
                "FROM read_parquet(?)",
                [str(self.odds_path)],
            ).fetchall()
        out: Dict[str, PreMatchOddsSnapshot] = {}
        for r in rows:
            snap = PreMatchOddsSnapshot(
                fixture_id=r[0],
                source_book=r[1] or "Pinnacle",
                odds_home=float(r[2]) if r[2] is not None else None,
                odds_draw=float(r[3]) if r[3] is not None else None,
                odds_away=float(r[4]) if r[4] is not None else None,
                ah_line=float(r[5]) if r[5] is not None else None,
                ah_home_odds=float(r[6]) if r[6] is not None else None,
                ah_away_odds=float(r[7]) if r[7] is not None else None,
                over_2_5_odds=float(r[8]) if r[8] is not None else None,
                under_2_5_odds=float(r[9]) if r[9] is not None else None,
                closing_home=float(r[10]) if r[10] is not None else None,
                closing_draw=float(r[11]) if r[11] is not None else None,
                closing_away=float(r[12]) if r[12] is not None else None,
                observed_at=_to_utc(r[13]) if r[13] is not None else None,
                effective_from=_to_utc(r[14]) if r[14] is not None else None,
            )
            out[snap.fixture_id] = snap
        return out

    def get_fixture_revisions_history(self, fixture_id: str) -> List[FixtureRevision]:
        with self._connect() as con:
            rows = con.execute(
                "SELECT revision_id, fixture_id, kickoff_utc, status, venue, is_neutral_venue, "
                "observed_at, effective_from, revision_seq, reason "
                "FROM read_parquet(?) WHERE fixture_id = ? ORDER BY revision_seq ASC",
                [str(self.fixture_revisions_path), fixture_id],
            ).fetchall()
        return [
            FixtureRevision(
                revision_id=r[0],
                fixture_id=r[1],
                kickoff_utc=_to_utc(r[2]),
                status=r[3],
                venue=r[4],
                is_neutral_venue=bool(r[5]),
                observed_at=_to_utc(r[6]),
                effective_from=_to_utc(r[7]),
                revision_seq=int(r[8]),
                reason=r[9],
            )
            for r in rows
        ]

    def get_result_revisions_history(self, fixture_id: str) -> List[ResultRevision]:
        with self._connect() as con:
            rows = con.execute(
                "SELECT revision_id, fixture_id, home_goals, away_goals, observed_at, "
                "effective_from, revision_seq, is_regulation_time, reason "
                "FROM read_parquet(?) WHERE fixture_id = ? ORDER BY revision_seq ASC",
                [str(self.result_revisions_path), fixture_id],
            ).fetchall()
        return [
            ResultRevision(
                revision_id=r[0],
                fixture_id=r[1],
                home_goals=int(r[2]),
                away_goals=int(r[3]),
                observed_at=_to_utc(r[4]),
                effective_from=_to_utc(r[5]),
                revision_seq=int(r[6]),
                is_regulation_time=bool(r[7]),
                reason=r[8],
            )
            for r in rows
        ]

    def list_all_fixture_revisions_grouped(self) -> Dict[str, List[FixtureRevision]]:
        """Batch-load all fixture revisions grouped by fixture_id in a single DuckDB query."""
        with self._connect() as con:
            rows = con.execute(
                "SELECT revision_id, fixture_id, kickoff_utc, status, venue, is_neutral_venue, "
                "observed_at, effective_from, revision_seq, reason "
                "FROM read_parquet(?) ORDER BY fixture_id ASC, revision_seq ASC",
                [str(self.fixture_revisions_path)],
            ).fetchall()
        grouped: Dict[str, List[FixtureRevision]] = {}
        for r in rows:
            rev = FixtureRevision(
                revision_id=r[0],
                fixture_id=r[1],
                kickoff_utc=_to_utc(r[2]),
                status=r[3],
                venue=r[4],
                is_neutral_venue=bool(r[5]),
                observed_at=_to_utc(r[6]),
                effective_from=_to_utc(r[7]),
                revision_seq=int(r[8]),
                reason=r[9],
            )
            grouped.setdefault(rev.fixture_id, []).append(rev)
        return grouped

    def list_all_result_revisions_grouped(self) -> Dict[str, List[ResultRevision]]:
        """Batch-load all result revisions grouped by fixture_id in a single DuckDB query."""
        with self._connect() as con:
            rows = con.execute(
                "SELECT revision_id, fixture_id, home_goals, away_goals, observed_at, "
                "effective_from, revision_seq, is_regulation_time, reason "
                "FROM read_parquet(?) ORDER BY fixture_id ASC, revision_seq ASC",
                [str(self.result_revisions_path)],
            ).fetchall()
        grouped: Dict[str, List[ResultRevision]] = {}
        for r in rows:
            rev = ResultRevision(
                revision_id=r[0],
                fixture_id=r[1],
                home_goals=int(r[2]),
                away_goals=int(r[3]),
                observed_at=_to_utc(r[4]),
                effective_from=_to_utc(r[5]),
                revision_seq=int(r[6]),
                is_regulation_time=bool(r[7]),
                reason=r[8],
            )
            grouped.setdefault(rev.fixture_id, []).append(rev)
        return grouped
