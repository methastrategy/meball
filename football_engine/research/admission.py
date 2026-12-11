"""Data admission gate, canonical identity, quarantine, and deterministic synthetic dataset."""

from __future__ import annotations

import csv
import hashlib
import json
import math
import random
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import pyarrow as pa
import pyarrow.parquet as pq

from football_engine.research.contracts import (
    CanonicalFixture,
    CanonicalTeam,
    CompetitionCode,
    FixtureRevision,
    PreMatchOddsSnapshot,
    QuarantineRecord,
    ResultRevision,
    SourceManifest,
)

ALLOWED_COMPETITIONS: frozenset[str] = frozenset({"EPL", "SERIE_A", "BUNDESLIGA", "UCL", "UEL"})
FORBIDDEN_SEASON_CODE = "DATA_BLOCKED:SEASON_2025_26_FORBIDDEN"
_SEASON_2025_26_RE = re.compile(r"^\s*2025\s*[-/_]\s*(?:20)?26\s*$")


def is_forbidden_season(season: str) -> bool:
    return bool(_SEASON_2025_26_RE.match(season or ""))


def canonical_id(source_id: str, entity_kind: str, provider_id: str) -> str:
    raw = f"{source_id}:{entity_kind}:{provider_id}".encode("utf-8")
    digest = hashlib.sha256(raw).hexdigest()[:12]
    prefix_map = {
        "fixture": "fx",
        "team": "tm",
        "fixture_revision": "frev",
        "result_revision": "rrev",
        "quarantine": "quar",
    }
    prefix = prefix_map.get(entity_kind, entity_kind[:4])
    return f"{prefix}_{digest}"


def _parse_utc(value: str) -> datetime:
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _sha256_dir(paths: Sequence[Path]) -> str:
    h = hashlib.sha256()
    for p in sorted(paths, key=lambda item: item.name):
        if p.is_file():
            h.update(p.name.encode("utf-8"))
            h.update(_sha256_file(p).encode("utf-8"))
    return h.hexdigest()


def _write_parquet(records: Sequence[Any], out_path: Path, schema: pa.Schema) -> None:
    rows = [r.model_dump(mode="json") if hasattr(r, "model_dump") else dict(r) for r in records]
    if not rows:
        empty_cols: Dict[str, List[Any]] = {field.name: [] for field in schema}
        table = pa.Table.from_pydict(empty_cols, schema=schema)
    else:
        col_data: Dict[str, List[Any]] = {}
        for field in schema:
            col_data[field.name] = [row.get(field.name) for row in rows]
        table = pa.Table.from_pydict(col_data, schema=schema)
    pq.write_table(table, out_path)


TEAMS_SCHEMA = pa.schema([
    ("team_id", pa.string()),
    ("canonical_name", pa.string()),
    ("competition_code", pa.string()),
    ("provider_id", pa.string()),
    ("source_id", pa.string()),
    ("aliases", pa.list_(pa.string())),
])

FIXTURES_SCHEMA = pa.schema([
    ("fixture_id", pa.string()),
    ("provider_fixture_id", pa.string()),
    ("source_id", pa.string()),
    ("competition_code", pa.string()),
    ("season", pa.string()),
    ("matchday", pa.int64()),
    ("home_team_id", pa.string()),
    ("away_team_id", pa.string()),
    ("home_team_name", pa.string()),
    ("away_team_name", pa.string()),
    ("is_neutral_venue", pa.bool_()),
    ("created_at", pa.string()),
])

FIXTURE_REVISIONS_SCHEMA = pa.schema([
    ("revision_id", pa.string()),
    ("fixture_id", pa.string()),
    ("kickoff_utc", pa.string()),
    ("status", pa.string()),
    ("venue", pa.string()),
    ("is_neutral_venue", pa.bool_()),
    ("observed_at", pa.string()),
    ("effective_from", pa.string()),
    ("revision_seq", pa.int64()),
    ("reason", pa.string()),
])

RESULT_REVISIONS_SCHEMA = pa.schema([
    ("revision_id", pa.string()),
    ("fixture_id", pa.string()),
    ("home_goals", pa.int64()),
    ("away_goals", pa.int64()),
    ("home_shots", pa.int64()),
    ("away_shots", pa.int64()),
    ("home_sot", pa.int64()),
    ("away_sot", pa.int64()),
    ("observed_at", pa.string()),
    ("effective_from", pa.string()),
    ("revision_seq", pa.int64()),
    ("is_regulation_time", pa.bool_()),
    ("reason", pa.string()),
])

ODDS_SCHEMA = pa.schema([
    ("fixture_id", pa.string()),
    ("source_book", pa.string()),
    ("odds_home", pa.float64()),
    ("odds_draw", pa.float64()),
    ("odds_away", pa.float64()),
    ("ah_line", pa.float64()),
    ("ah_home_odds", pa.float64()),
    ("ah_away_odds", pa.float64()),
    ("over_2_5_odds", pa.float64()),
    ("under_2_5_odds", pa.float64()),
    ("closing_home", pa.float64()),
    ("closing_draw", pa.float64()),
    ("closing_away", pa.float64()),
    ("observed_at", pa.string()),
    ("effective_from", pa.string()),
])

QUARANTINE_SCHEMA = pa.schema([
    ("quarantine_id", pa.string()),
    ("source_id", pa.string()),
    ("raw_identifier", pa.string()),
    ("entity_kind", pa.string()),
    ("reason_code", pa.string()),
    ("detail", pa.string()),
    ("observed_at", pa.string()),
])


def generate_synthetic_dataset(out_dir: str | Path) -> Dict[str, Any]:
    """Generate a deterministic local synthetic dataset (2023/24 - 2024/25) + test edge cases."""
    root = Path(out_dir)
    root.mkdir(parents=True, exist_ok=True)
    rng = random.Random(20261206)

    league_teams: Dict[CompetitionCode, List[Tuple[str, float]]] = {
        "EPL": [
            ("Arsenal", 1710.0),
            ("Liverpool", 1720.0),
            ("Man City", 1735.0),
            ("Chelsea", 1620.0),
            ("Newcastle", 1595.0),
            ("Aston Villa", 1580.0),
        ],
        "SERIE_A": [
            ("Inter", 1705.0),
            ("Napoli", 1650.0),
            ("AC Milan", 1630.0),
            ("Juventus", 1640.0),
            ("Atalanta", 1615.0),
            ("Roma", 1575.0),
        ],
        "BUNDESLIGA": [
            ("Bayern Munich", 1730.0),
            ("Leverkusen", 1695.0),
            ("Dortmund", 1635.0),
            ("RB Leipzig", 1625.0),
            ("Stuttgart", 1590.0),
            ("Frankfurt", 1565.0),
        ],
        "UCL": [
            ("Real Madrid", 1745.0),
            ("PSG", 1680.0),
            ("Barcelona", 1690.0),
            ("Benfica", 1585.0),
        ],
        "UEL": [
            ("Tottenham", 1605.0),
            ("Lazio", 1585.0),
            ("Athletic Club", 1595.0),
            ("Lyon", 1560.0),
        ],
    }

    source_id = "synth_local_v1"
    teams_rows: List[Dict[str, Any]] = []
    team_id_by_name: Dict[str, str] = {}
    team_strength: Dict[str, float] = {}

    for comp, entries in league_teams.items():
        for idx, (name, strength) in enumerate(entries, start=1):
            prov_id = f"{comp.lower()}_{idx:02d}"
            tid = canonical_id(source_id, "team", prov_id)
            team_id_by_name[name] = tid
            team_strength[tid] = strength
            teams_rows.append({
                "team_id": tid,
                "canonical_name": name,
                "competition_code": comp,
                "provider_id": prov_id,
                "source_id": source_id,
                "aliases": "|".join([name, name.upper()]),
            })

    # Cold-start debut team (only 2 historical matches before its target fixture)
    cold_start_prov = "epl_cold_99"
    cold_start_id = canonical_id(source_id, "team", cold_start_prov)
    team_id_by_name["Luton Debut"] = cold_start_id
    team_strength[cold_start_id] = 1450.0
    teams_rows.append({
        "team_id": cold_start_id,
        "canonical_name": "Luton Debut",
        "competition_code": "EPL",
        "provider_id": cold_start_prov,
        "source_id": source_id,
        "aliases": "Luton Debut",
    })

    fixtures_rows: List[Dict[str, Any]] = []
    frev_rows: List[Dict[str, Any]] = []
    rrev_rows: List[Dict[str, Any]] = []

    seasons = [
        ("2023/24", datetime(2023, 8, 12, 14, 0, tzinfo=timezone.utc)),
        ("2024/25", datetime(2024, 8, 17, 14, 0, tzinfo=timezone.utc)),
    ]

    fx_counter = 0
    postponed_fixture_id: Optional[str] = None
    revised_result_fixture_id: Optional[str] = None
    neutral_final_fixture_id: Optional[str] = None

    def _poisson_sample(lam: float) -> int:
        l_val = math.exp(-lam)
        k = 0
        p = 1.0
        while p > l_val:
            k += 1
            p *= rng.random()
        return max(0, k - 1)

    for season_label, season_start in seasons:
        for comp_idx, (comp, entries) in enumerate(league_teams.items()):
            names = [e[0] for e in entries]
            pairings: List[Tuple[str, str]] = []
            for i in range(len(names)):
                for j in range(len(names)):
                    if i != j:
                        pairings.append((names[i], names[j]))

            for md_idx, (home_name, away_name) in enumerate(pairings, start=1):
                fx_counter += 1
                prov_fx_id = f"{season_label.replace('/', '')}_{comp}_{fx_counter:04d}"
                fx_id = canonical_id(source_id, "fixture", prov_fx_id)
                home_id = team_id_by_name[home_name]
                away_id = team_id_by_name[away_name]

                day_offset = (md_idx - 1) * 7 + (comp_idx % 3)
                kickoff = season_start + timedelta(days=day_offset, hours=(fx_counter % 3) * 2)
                created_at = kickoff - timedelta(days=14)
                is_neutral = (
                    season_label == "2024/25"
                    and comp == "UCL"
                    and md_idx == len(pairings)
                )
                if is_neutral:
                    neutral_final_fixture_id = fx_id

                fixtures_rows.append({
                    "fixture_id": fx_id,
                    "provider_fixture_id": prov_fx_id,
                    "source_id": source_id,
                    "competition_code": comp,
                    "season": season_label,
                    "matchday": md_idx,
                    "home_team_id": home_id,
                    "away_team_id": away_id,
                    "home_team_name": home_name,
                    "away_team_name": away_name,
                    "is_neutral_venue": str(is_neutral).lower(),
                    "created_at": created_at.isoformat(),
                })

                # Initial schedule revision
                frev_rows.append({
                    "revision_id": canonical_id(source_id, "fixture_revision", f"{prov_fx_id}_1"),
                    "fixture_id": fx_id,
                    "kickoff_utc": kickoff.isoformat(),
                    "status": "SCHEDULED",
                    "venue": "Neutral Final Stadium" if is_neutral else f"{home_name} Stadium",
                    "is_neutral_venue": str(is_neutral).lower(),
                    "observed_at": created_at.isoformat(),
                    "effective_from": created_at.isoformat(),
                    "revision_seq": 1,
                    "reason": "initial_schedule",
                })

                # Special Case 1: Schedule revision (postponed by 3 days)
                actual_kickoff = kickoff
                if season_label == "2024/25" and comp == "EPL" and md_idx == 10 and postponed_fixture_id is None:
                    postponed_fixture_id = fx_id
                    actual_kickoff = kickoff + timedelta(days=3)
                    rev_obs = kickoff - timedelta(hours=12)
                    frev_rows.append({
                        "revision_id": canonical_id(source_id, "fixture_revision", f"{prov_fx_id}_2"),
                        "fixture_id": fx_id,
                        "kickoff_utc": actual_kickoff.isoformat(),
                        "status": "POSTPONED",
                        "venue": f"{home_name} Stadium",
                        "is_neutral_venue": "false",
                        "observed_at": rev_obs.isoformat(),
                        "effective_from": rev_obs.isoformat(),
                        "revision_seq": 2,
                        "reason": "weather_postponement",
                    })

                # Simulate goals from Elo difference
                elo_diff = (team_strength[home_id] - team_strength[away_id] + (0.0 if is_neutral else 55.0)) / 400.0
                lam_h = max(0.35, min(3.2, 1.38 * (10.0 ** (elo_diff * 0.35))))
                lam_a = max(0.30, min(2.8, 1.12 * (10.0 ** (-elo_diff * 0.35))))
                hg = _poisson_sample(lam_h)
                ag = _poisson_sample(lam_a)

                res_obs = actual_kickoff + timedelta(hours=2)
                rrev_rows.append({
                    "revision_id": canonical_id(source_id, "result_revision", f"{prov_fx_id}_r1"),
                    "fixture_id": fx_id,
                    "home_goals": hg,
                    "away_goals": ag,
                    "observed_at": res_obs.isoformat(),
                    "effective_from": res_obs.isoformat(),
                    "revision_seq": 1,
                    "is_regulation_time": "true",
                    "reason": "full_time_official",
                })

                # Special Case 2: Retroactive result revision (e.g. dubious goal panel / correction 24h later)
                if season_label == "2024/25" and comp == "SERIE_A" and md_idx == 8 and revised_result_fixture_id is None:
                    revised_result_fixture_id = fx_id
                    rev2_obs = res_obs + timedelta(hours=24)
                    rrev_rows.append({
                        "revision_id": canonical_id(source_id, "result_revision", f"{prov_fx_id}_r2"),
                        "fixture_id": fx_id,
                        "home_goals": hg + 1,
                        "away_goals": ag,
                        "observed_at": rev2_obs.isoformat(),
                        "effective_from": rev2_obs.isoformat(),
                        "revision_seq": 2,
                        "is_regulation_time": "true",
                        "reason": "retroactive_panel_correction",
                    })

    # Special Case 3: Cold-start team fixture in 2024/25 (only 1 prior match)
    cold_kickoff = datetime(2024, 11, 2, 15, 0, tzinfo=timezone.utc)
    for idx_cs, (opp_name, ko, has_result) in enumerate(
        [("Arsenal", cold_kickoff - timedelta(days=14), True), ("Liverpool", cold_kickoff, True)],
        start=1,
    ):
        prov_fx_id = f"202425_EPL_COLD_{idx_cs:02d}"
        fx_id = canonical_id(source_id, "fixture", prov_fx_id)
        opp_id = team_id_by_name[opp_name]
        fixtures_rows.append({
            "fixture_id": fx_id,
            "provider_fixture_id": prov_fx_id,
            "source_id": source_id,
            "competition_code": "EPL",
            "season": "2024/25",
            "matchday": 90 + idx_cs,
            "home_team_id": cold_start_id,
            "away_team_id": opp_id,
            "home_team_name": "Luton Debut",
            "away_team_name": opp_name,
            "is_neutral_venue": "false",
            "created_at": (ko - timedelta(days=7)).isoformat(),
        })
        frev_rows.append({
            "revision_id": canonical_id(source_id, "fixture_revision", f"{prov_fx_id}_1"),
            "fixture_id": fx_id,
            "kickoff_utc": ko.isoformat(),
            "status": "SCHEDULED",
            "venue": "Kenilworth Road",
            "is_neutral_venue": "false",
            "observed_at": (ko - timedelta(days=7)).isoformat(),
            "effective_from": (ko - timedelta(days=7)).isoformat(),
            "revision_seq": 1,
            "reason": "initial_schedule",
        })
        if has_result:
            rrev_rows.append({
                "revision_id": canonical_id(source_id, "result_revision", f"{prov_fx_id}_r1"),
                "fixture_id": fx_id,
                "home_goals": 0,
                "away_goals": 2,
                "observed_at": (ko + timedelta(hours=2)).isoformat(),
                "effective_from": (ko + timedelta(hours=2)).isoformat(),
                "revision_seq": 1,
                "is_regulation_time": "true",
                "reason": "full_time_official",
            })

    # Special Case 4: Duplicate & Ambiguous rows for quarantine testing
    if fixtures_rows:
        dup = dict(fixtures_rows[0])
        fixtures_rows.append(dup)
        ambiguous = dict(fixtures_rows[1])
        ambiguous["provider_fixture_id"] = "AMBIGUOUS_TEAM_ROW_001"
        ambiguous["fixture_id"] = canonical_id(source_id, "fixture", "AMBIGUOUS_TEAM_ROW_001")
        ambiguous["away_team_id"] = "UNKNOWN_ALIAS_ID"
        ambiguous["away_team_name"] = "Unknown FC"
        fixtures_rows.append(ambiguous)

    def _write_csv(path: Path, fieldnames: List[str], rows: List[Dict[str, Any]]) -> None:
        with path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    teams_csv = root / "teams.csv"
    fixtures_csv = root / "fixtures.csv"
    frev_csv = root / "fixture_revisions.csv"
    rrev_csv = root / "result_revisions.csv"

    _write_csv(teams_csv, ["team_id", "canonical_name", "competition_code", "provider_id", "source_id", "aliases"], teams_rows)
    _write_csv(
        fixtures_csv,
        [
            "fixture_id",
            "provider_fixture_id",
            "source_id",
            "competition_code",
            "season",
            "matchday",
            "home_team_id",
            "away_team_id",
            "home_team_name",
            "away_team_name",
            "is_neutral_venue",
            "created_at",
        ],
        fixtures_rows,
    )
    _write_csv(
        frev_csv,
        [
            "revision_id",
            "fixture_id",
            "kickoff_utc",
            "status",
            "venue",
            "is_neutral_venue",
            "observed_at",
            "effective_from",
            "revision_seq",
            "reason",
        ],
        frev_rows,
    )
    _write_csv(
        rrev_csv,
        [
            "revision_id",
            "fixture_id",
            "home_goals",
            "away_goals",
            "observed_at",
            "effective_from",
            "revision_seq",
            "is_regulation_time",
            "reason",
        ],
        rrev_rows,
    )

    # Special Case 5: Forbidden 2025/26 test artifact (must be rejected at admission)
    forbidden_csv = root / "forbidden_2025_26.csv"
    _write_csv(
        forbidden_csv,
        ["provider_fixture_id", "competition_code", "season", "home_team_name", "away_team_name"],
        [
            {
                "provider_fixture_id": "202526_EPL_0001",
                "competition_code": "EPL",
                "season": "2025/26",
                "home_team_name": "Arsenal",
                "away_team_name": "Liverpool",
            }
        ],
    )

    manifest_data = {
        "source_id": source_id,
        "license_name": "CC0-1.0-Synthetic-Research",
        "license_approved": True,
        "competitions": sorted(ALLOWED_COMPETITIONS),
        "seasons": ["2023/24", "2024/25"],
        "generated_at": "2026-12-06T00:00:00+00:00",
        "special_cases": {
            "postponed_fixture_id": postponed_fixture_id,
            "revised_result_fixture_id": revised_result_fixture_id,
            "neutral_final_fixture_id": neutral_final_fixture_id,
            "cold_start_team_id": cold_start_id,
        },
    }
    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps(manifest_data, indent=2), encoding="utf-8")

    return {
        "out_dir": str(root),
        "teams_count": len(teams_rows),
        "fixtures_count": len(fixtures_rows),
        "fixture_revisions_count": len(frev_rows),
        "result_revisions_count": len(rrev_rows),
        "special_cases": manifest_data["special_cases"],
    }


def ingest_source_directory(
    source_dir: str | Path,
    dataset_version: str,
    research_root: str | Path = "data/research",
) -> SourceManifest:
    """Admit, validate, quarantine, and persist a source directory into Parquet."""
    src = Path(source_dir)
    if not src.exists():
        raise FileNotFoundError(f"Source directory not found: {src}")

    manifest_file = src / "manifest.json"
    if not manifest_file.exists():
        raise FileNotFoundError(f"manifest.json missing in {src}")

    raw_manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    source_id = str(raw_manifest.get("source_id", src.name))
    license_name = str(raw_manifest.get("license_name", "UNKNOWN"))
    license_approved = bool(raw_manifest.get("license_approved", False))
    seasons = [str(s) for s in raw_manifest.get("seasons", [])]
    competitions = [str(c) for c in raw_manifest.get("competitions", [])]

    source_files = [
        src / "manifest.json",
        src / "teams.csv",
        src / "fixtures.csv",
        src / "fixture_revisions.csv",
        src / "result_revisions.csv",
    ]
    source_hash = _sha256_dir(source_files)
    now_utc = datetime.now(timezone.utc)

    # Hard License Gate
    if not license_approved:
        raise PermissionError(f"DATA_BLOCKED:LICENSE_UNAPPROVED for source {source_id}")

    # Hard Season Policy Gate (Manifest level)
    for season in seasons:
        if is_forbidden_season(season):
            raise ValueError(f"{FORBIDDEN_SEASON_CODE}: manifest references {season}")

    # Load teams
    teams: List[CanonicalTeam] = []
    known_team_ids: set[str] = set()
    seen_provider_teams: set[str] = set()
    quarantine: List[QuarantineRecord] = []

    teams_csv = src / "teams.csv"
    if teams_csv.exists():
        with teams_csv.open("r", encoding="utf-8", newline="") as f:
            for idx, row in enumerate(csv.DictReader(f), start=1):
                comp = (row.get("competition_code") or "").strip()
                prov_id = (row.get("provider_id") or "").strip()
                canon_name = (row.get("canonical_name") or "").strip()
                if comp not in ALLOWED_COMPETITIONS:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"team_{idx}_{prov_id}"),
                            source_id=source_id,
                            raw_identifier=prov_id or f"team_row_{idx}",
                            entity_kind="team",
                            reason_code="COMPETITION_NOT_ALLOWED",
                            detail=f"Competition {comp!r} not in allowlist",
                            observed_at=now_utc,
                        )
                    )
                    continue
                if not prov_id or not canon_name or prov_id in seen_provider_teams:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"team_dup_{idx}_{prov_id}"),
                            source_id=source_id,
                            raw_identifier=prov_id or f"team_row_{idx}",
                            entity_kind="team",
                            reason_code="DUPLICATE_OR_MISSING_PROVIDER_ID",
                            detail="Duplicate or empty team provider_id / canonical_name",
                            observed_at=now_utc,
                        )
                    )
                    continue
                tid = (row.get("team_id") or "").strip() or canonical_id(
                    source_id, "team", prov_id
                )
                aliases_raw = (row.get("aliases") or "").strip()
                aliases = [a for a in aliases_raw.split("|") if a] if aliases_raw else [canon_name]
                team = CanonicalTeam(
                    team_id=tid,
                    canonical_name=canon_name,
                    competition_code=comp,  # type: ignore[arg-type]
                    provider_id=prov_id,
                    source_id=source_id,
                    aliases=aliases,
                )
                seen_provider_teams.add(prov_id)
                teams.append(team)
                known_team_ids.add(team.team_id)

    # Load fixtures with quarantine & 2025/26 row gate
    fixtures: List[CanonicalFixture] = []
    seen_provider_fx: set[str] = set()
    admitted_fixture_ids: set[str] = set()

    fixtures_csv = src / "fixtures.csv"
    if fixtures_csv.exists():
        with fixtures_csv.open("r", encoding="utf-8", newline="") as f:
            for idx, row in enumerate(csv.DictReader(f), start=1):
                prov_fx_id = (row.get("provider_fixture_id") or "").strip()
                season = (row.get("season") or "").strip()
                comp = (row.get("competition_code") or "").strip()

                if is_forbidden_season(season):
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"fx_2526_{idx}_{prov_fx_id}"),
                            source_id=source_id,
                            raw_identifier=prov_fx_id or f"row_{idx}",
                            entity_kind="fixture",
                            reason_code=FORBIDDEN_SEASON_CODE,
                            detail=f"Season {season!r} is strictly denied by policy",
                            observed_at=now_utc,
                        )
                    )
                    continue

                if comp not in ALLOWED_COMPETITIONS:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"fx_comp_{idx}_{prov_fx_id}"),
                            source_id=source_id,
                            raw_identifier=prov_fx_id or f"row_{idx}",
                            entity_kind="fixture",
                            reason_code="COMPETITION_NOT_ALLOWED",
                            detail=f"Competition {comp!r} not in allowlist",
                            observed_at=now_utc,
                        )
                    )
                    continue

                if not prov_fx_id or prov_fx_id in seen_provider_fx:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"fx_dup_{idx}_{prov_fx_id}"),
                            source_id=source_id,
                            raw_identifier=prov_fx_id or f"row_{idx}",
                            entity_kind="fixture",
                            reason_code="DUPLICATE_OR_MISSING_PROVIDER_ID",
                            detail="Duplicate or empty provider_fixture_id",
                            observed_at=now_utc,
                        )
                    )
                    continue

                home_id = (row.get("home_team_id") or "").strip()
                away_id = (row.get("away_team_id") or "").strip()
                if home_id not in known_team_ids or away_id not in known_team_ids:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"fx_team_{idx}_{prov_fx_id}"),
                            source_id=source_id,
                            raw_identifier=prov_fx_id,
                            entity_kind="fixture",
                            reason_code="AMBIGUOUS_OR_UNKNOWN_TEAM_ID",
                            detail=f"Unknown team ID: home={home_id}, away={away_id}",
                            observed_at=now_utc,
                        )
                    )
                    continue

                try:
                    fx = CanonicalFixture(
                        fixture_id=(row.get("fixture_id") or "").strip()
                        or canonical_id(source_id, "fixture", prov_fx_id),
                        provider_fixture_id=prov_fx_id,
                        source_id=source_id,
                        competition_code=comp,  # type: ignore[arg-type]
                        season=season,
                        matchday=int(row.get("matchday") or 1),
                        home_team_id=home_id,
                        away_team_id=away_id,
                        home_team_name=(row.get("home_team_name") or "").strip(),
                        away_team_name=(row.get("away_team_name") or "").strip(),
                        is_neutral_venue=(row.get("is_neutral_venue") or "").strip().lower() == "true",
                        created_at=_parse_utc(row["created_at"]) if row.get("created_at") else now_utc,
                    )
                except Exception as exc:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"fx_err_{idx}_{prov_fx_id}"),
                            source_id=source_id,
                            raw_identifier=prov_fx_id,
                            entity_kind="fixture",
                            reason_code="INVALID_FIXTURE_ROW",
                            detail=str(exc),
                            observed_at=now_utc,
                        )
                    )
                    continue

                seen_provider_fx.add(prov_fx_id)
                fixtures.append(fx)
                admitted_fixture_ids.add(fx.fixture_id)

    # Check if any extra forbidden 2025/26 file exists in source_dir and log it as blocked in quarantine
    forbidden_probe = src / "forbidden_2025_26.csv"
    if forbidden_probe.exists():
        quarantine.append(
            QuarantineRecord(
                quarantine_id=canonical_id(source_id, "quarantine", "forbidden_2025_26_probe"),
                source_id=source_id,
                raw_identifier="forbidden_2025_26.csv",
                entity_kind="manifest",
                reason_code=FORBIDDEN_SEASON_CODE,
                detail="Blocked 2025/26 source file during admission scan",
                observed_at=now_utc,
            )
        )

    # Load fixture_revisions
    f_revs: List[FixtureRevision] = []
    frev_csv = src / "fixture_revisions.csv"
    if frev_csv.exists():
        with frev_csv.open("r", encoding="utf-8", newline="") as f:
            for idx, row in enumerate(csv.DictReader(f), start=1):
                fx_id = (row.get("fixture_id") or "").strip()
                if fx_id not in admitted_fixture_ids:
                    continue
                try:
                    f_revs.append(
                        FixtureRevision(
                            revision_id=(row.get("revision_id") or "").strip()
                            or canonical_id(source_id, "fixture_revision", f"{fx_id}_{idx}"),
                            fixture_id=fx_id,
                            kickoff_utc=_parse_utc(row["kickoff_utc"]),
                            status=(row.get("status") or "SCHEDULED").strip(),  # type: ignore[arg-type]
                            venue=(row.get("venue") or None),
                            is_neutral_venue=(row.get("is_neutral_venue") or "").strip().lower() == "true",
                            observed_at=_parse_utc(row["observed_at"]),
                            effective_from=_parse_utc(row["effective_from"]),
                            revision_seq=int(row.get("revision_seq") or 1),
                            reason=(row.get("reason") or None),
                        )
                    )
                except Exception as exc:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"frev_err_{idx}_{fx_id}"),
                            source_id=source_id,
                            raw_identifier=fx_id or f"frev_row_{idx}",
                            entity_kind="fixture",
                            reason_code="INVALID_FIXTURE_REVISION",
                            detail=str(exc),
                            observed_at=now_utc,
                        )
                    )

    # Load result_revisions
    def _opt_int(val: Optional[str]) -> Optional[int]:
        s = (val or "").strip()
        if not s:
            return None
        return int(float(s))

    def _opt_float(val: Optional[str]) -> Optional[float]:
        s = (val or "").strip()
        if not s:
            return None
        v = float(s)
        return v if math.isfinite(v) else None

    r_revs: List[ResultRevision] = []
    rrev_csv = src / "result_revisions.csv"
    if rrev_csv.exists():
        with rrev_csv.open("r", encoding="utf-8", newline="") as f:
            for idx, row in enumerate(csv.DictReader(f), start=1):
                fx_id = (row.get("fixture_id") or "").strip()
                if fx_id not in admitted_fixture_ids:
                    continue
                try:
                    r_revs.append(
                        ResultRevision(
                            revision_id=(row.get("revision_id") or "").strip()
                            or canonical_id(source_id, "result_revision", f"{fx_id}_{idx}"),
                            fixture_id=fx_id,
                            home_goals=int(row["home_goals"]),
                            away_goals=int(row["away_goals"]),
                            home_shots=_opt_int(row.get("home_shots")),
                            away_shots=_opt_int(row.get("away_shots")),
                            home_sot=_opt_int(row.get("home_sot")),
                            away_sot=_opt_int(row.get("away_sot")),
                            observed_at=_parse_utc(row["observed_at"]),
                            effective_from=_parse_utc(row["effective_from"]),
                            revision_seq=int(row.get("revision_seq") or 1),
                            is_regulation_time=(row.get("is_regulation_time") or "true").strip().lower() == "true",
                            reason=(row.get("reason") or None),
                        )
                    )
                except Exception as exc:
                    quarantine.append(
                        QuarantineRecord(
                            quarantine_id=canonical_id(source_id, "quarantine", f"rrev_err_{idx}_{fx_id}"),
                            source_id=source_id,
                            raw_identifier=fx_id or f"rrev_row_{idx}",
                            entity_kind="result",
                            reason_code="INVALID_RESULT_REVISION",
                            detail=str(exc),
                            observed_at=now_utc,
                        )
                    )

    # Load optional pre_match_odds (odds.csv)
    odds_rows: List[PreMatchOddsSnapshot] = []
    odds_csv = src / "odds.csv"
    if odds_csv.exists():
        with odds_csv.open("r", encoding="utf-8", newline="") as f:
            for idx, row in enumerate(csv.DictReader(f), start=1):
                fx_id = (row.get("fixture_id") or "").strip()
                if fx_id not in admitted_fixture_ids:
                    continue
                try:
                    odds_rows.append(
                        PreMatchOddsSnapshot(
                            fixture_id=fx_id,
                            observed_at=_parse_utc(row["observed_at"]) if row.get("observed_at") else None,
                            effective_from=_parse_utc(row["effective_from"]) if row.get("effective_from") else None,
                            source_book=(row.get("source_book") or "Pinnacle").strip(),
                            odds_home=_opt_float(row.get("odds_home")),
                            odds_draw=_opt_float(row.get("odds_draw")),
                            odds_away=_opt_float(row.get("odds_away")),
                            ah_line=_opt_float(row.get("ah_line")),
                            ah_home_odds=_opt_float(row.get("ah_home_odds")),
                            ah_away_odds=_opt_float(row.get("ah_away_odds")),
                            over_2_5_odds=_opt_float(row.get("over_2_5_odds")),
                            under_2_5_odds=_opt_float(row.get("under_2_5_odds")),
                            closing_home=_opt_float(row.get("closing_home")),
                            closing_draw=_opt_float(row.get("closing_draw")),
                            closing_away=_opt_float(row.get("closing_away")),
                        )
                    )
                except Exception:
                    continue

    # Persist Parquet + manifest.json
    dest = Path(research_root) / dataset_version
    dest.mkdir(parents=True, exist_ok=True)

    _write_parquet(teams, dest / "teams.parquet", TEAMS_SCHEMA)
    _write_parquet(fixtures, dest / "fixtures.parquet", FIXTURES_SCHEMA)
    _write_parquet(f_revs, dest / "fixture_revisions.parquet", FIXTURE_REVISIONS_SCHEMA)
    _write_parquet(r_revs, dest / "result_revisions.parquet", RESULT_REVISIONS_SCHEMA)
    _write_parquet(odds_rows, dest / "pre_match_odds.parquet", ODDS_SCHEMA)
    _write_parquet(quarantine, dest / "quarantine.parquet", QUARANTINE_SCHEMA)

    manifest = SourceManifest(
        source_id=source_id,
        dataset_version=dataset_version,
        license_name=license_name,
        license_approved=license_approved,
        competitions=competitions or sorted({fx.competition_code for fx in fixtures}),
        seasons=seasons or sorted({fx.season for fx in fixtures}),
        source_hash=source_hash,
        ingested_at=now_utc,
        record_count=len(fixtures),
        quarantined_count=len(quarantine),
        blocked_reason=FORBIDDEN_SEASON_CODE if forbidden_probe.exists() else None,
    )
    (dest / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
    return manifest
