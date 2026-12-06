"""Tests for meBall 2.0 data admission, 2025/26 policy gate, quarantine, and DuckDB as-of queries."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from football_engine.research.admission import (
    ALLOWED_COMPETITIONS,
    FORBIDDEN_SEASON_CODE,
    canonical_id,
    generate_synthetic_dataset,
    ingest_source_directory,
    is_forbidden_season,
)
from football_engine.research.store import ResearchStore


def test_forbidden_season_variants():
    for s in ["2025/26", "2025-26", "2025/2026", "2025_26", " 2025/26 "]:
        assert is_forbidden_season(s) is True
    for s in ["2023/24", "2024/25", "2024-25"]:
        assert is_forbidden_season(s) is False


def test_canonical_id_is_deterministic():
    a = canonical_id("src1", "fixture", "12345")
    b = canonical_id("src1", "fixture", "12345")
    c = canonical_id("src1", "fixture", "99999")
    assert a == b
    assert a != c
    assert a.startswith("fx_")


def test_manifest_2025_26_is_rejected_before_write(tmp_path: Path):
    src = tmp_path / "bad_src"
    src.mkdir()
    (src / "manifest.json").write_text(
        json.dumps({
            "source_id": "bad_2526",
            "license_name": "CC0",
            "license_approved": True,
            "competitions": ["EPL"],
            "seasons": ["2025/26"],
        }),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match=FORBIDDEN_SEASON_CODE):
        ingest_source_directory(src, dataset_version="bad-v1", research_root=tmp_path / "research")
    assert not (tmp_path / "research" / "bad-v1").exists()


def test_unapproved_license_is_rejected(tmp_path: Path):
    src = tmp_path / "unlicensed"
    src.mkdir()
    (src / "manifest.json").write_text(
        json.dumps({
            "source_id": "unlic",
            "license_name": "PROPRIETARY",
            "license_approved": False,
            "competitions": ["EPL"],
            "seasons": ["2024/25"],
        }),
        encoding="utf-8",
    )
    with pytest.raises(PermissionError, match="DATA_BLOCKED:LICENSE_UNAPPROVED"):
        ingest_source_directory(src, dataset_version="unlic-v1", research_root=tmp_path / "research")


def test_synthetic_ingest_quarantine_and_as_of_revisions(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    res_root = tmp_path / "research"
    info = generate_synthetic_dataset(raw_dir)
    manifest = ingest_source_directory(raw_dir, dataset_version="synth-test", research_root=res_root)

    assert set(manifest.competitions) == set(ALLOWED_COMPETITIONS)
    assert "2025/26" not in manifest.seasons
    assert manifest.quarantined_count >= 3
    assert manifest.blocked_reason == FORBIDDEN_SEASON_CODE

    store = ResearchStore("synth-test", research_root=res_root)
    fixtures = store.list_fixtures()
    assert all(not is_forbidden_season(fx.season) for fx in fixtures)

    # Check quarantine records contain duplicate, unknown team, and 2025/26 probe
    quar = store.list_quarantine()
    codes = {q.reason_code for q in quar}
    assert FORBIDDEN_SEASON_CODE in codes
    assert "DUPLICATE_OR_MISSING_PROVIDER_ID" in codes
    assert "AMBIGUOUS_OR_UNKNOWN_TEAM_ID" in codes

    # Check schedule revision as-of query
    postponed_id = info["special_cases"]["postponed_fixture_id"]
    frev_hist = store.get_fixture_revisions_history(postponed_id)
    assert len(frev_hist) == 2
    before_postpone = frev_hist[1].observed_at - timedelta(minutes=1)
    rev1 = store.as_of_fixture_revision(postponed_id, before_postpone)
    rev2 = store.as_of_fixture_revision(postponed_id, frev_hist[1].observed_at)
    assert rev1 is not None and rev1.revision_seq == 1
    assert rev2 is not None and rev2.revision_seq == 2
    assert rev2.kickoff_utc > rev1.kickoff_utc

    # Check retroactive result revision as-of query
    revised_id = info["special_cases"]["revised_result_fixture_id"]
    rrev_hist = store.get_result_revisions_history(revised_id)
    assert len(rrev_hist) == 2
    res_before = {r.fixture_id: r for r in store.as_of_results(rrev_hist[1].observed_at - timedelta(minutes=1))}
    res_after = {r.fixture_id: r for r in store.as_of_results(rrev_hist[1].observed_at)}
    assert res_before[revised_id].home_goals != res_after[revised_id].home_goals


def test_duplicate_team_and_malformed_revision_quarantined(tmp_path: Path):
    src = tmp_path / "ext"
    src.mkdir()
    (src / "manifest.json").write_text(
        json.dumps({
            "source_id": "ext_csv",
            "license_name": "CC0",
            "license_approved": True,
            "competitions": ["EPL"],
            "seasons": ["2024/25"],
        }),
        encoding="utf-8",
    )
    (src / "teams.csv").write_text(
        "team_id,canonical_name,competition_code,provider_id,source_id,aliases\n"
        ",Arsenal,EPL,epl_1,ext_csv,Arsenal\n"
        ",Arsenal Dup,EPL,epl_1,ext_csv,Arsenal\n"
        ",Liverpool,EPL,epl_2,ext_csv,Liverpool\n",
        encoding="utf-8",
    )
    fx_id = canonical_id("ext_csv", "fixture", "fx_1")
    t1 = canonical_id("ext_csv", "team", "epl_1")
    t2 = canonical_id("ext_csv", "team", "epl_2")
    (src / "fixtures.csv").write_text(
        "fixture_id,provider_fixture_id,source_id,competition_code,season,matchday,home_team_id,away_team_id,home_team_name,away_team_name,is_neutral_venue,created_at\n"
        f"{fx_id},fx_1,ext_csv,EPL,2024/25,1,{t1},{t2},Arsenal,Liverpool,false,2024-08-01T12:00:00Z\n",
        encoding="utf-8",
    )
    (src / "result_revisions.csv").write_text(
        "revision_id,fixture_id,home_goals,away_goals,observed_at,effective_from,revision_seq,is_regulation_time,reason\n"
        f",{fx_id},-1,2,2024-08-17T16:00:00Z,2024-08-17T16:00:00Z,1,true,bad_negative\n",
        encoding="utf-8",
    )
    manifest = ingest_source_directory(src, dataset_version="ext-v1", research_root=tmp_path / "res")
    assert manifest.record_count == 1
    assert manifest.quarantined_count == 2
    store = ResearchStore("ext-v1", research_root=tmp_path / "res")
    assert len(store.list_teams()) == 2
    reasons = {q.reason_code for q in store.list_quarantine()}
    assert reasons == {"DUPLICATE_OR_MISSING_PROVIDER_ID", "INVALID_RESULT_REVISION"}
