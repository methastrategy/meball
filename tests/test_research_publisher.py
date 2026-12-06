"""Tests for immutable JSON release publisher, SHA-256 verification, and atomic restore."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from football_engine.research.admission import generate_synthetic_dataset, ingest_source_directory
from football_engine.research.backtest import run_walk_forward_backtest
from football_engine.research.publisher import publish_release, restore_release, verify_release_directory
from football_engine.research.store import ResearchStore


def test_publish_verify_tamper_and_restore(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    res_root = tmp_path / "research"
    rel_root = tmp_path / "releases"

    generate_synthetic_dataset(raw_dir)
    ingest_source_directory(raw_dir, dataset_version="synth-pub", research_root=res_root)
    store = ResearchStore("synth-pub", research_root=res_root)
    run_walk_forward_backtest(store, experiment_id="exp-pub")

    m1 = publish_release(
        dataset_version="synth-pub",
        experiment_id="exp-pub",
        release_id="rel-v1",
        research_root=res_root,
        releases_root=rel_root,
    )
    active = json.loads((rel_root / "active.json").read_text(encoding="utf-8"))
    assert active["release_id"] == "rel-v1"
    assert (rel_root / "rel-v1" / "dates" / "index.json").exists()
    assert (rel_root / "rel-v1" / "data" / "sources.json").exists()
    assert (rel_root / "rel-v1" / "performance" / "summary.json").exists()

    # Publish second release
    m2 = publish_release(
        dataset_version="synth-pub",
        experiment_id="exp-pub",
        release_id="rel-v2",
        research_root=res_root,
        releases_root=rel_root,
    )
    assert m2.release_id == "rel-v2"
    active2 = json.loads((rel_root / "active.json").read_text(encoding="utf-8"))
    assert active2["release_id"] == "rel-v2"

    # Restore back to rel-v1
    restored = restore_release("rel-v1", releases_root=rel_root)
    assert restored.release_id == "rel-v1"
    active_restored = json.loads((rel_root / "active.json").read_text(encoding="utf-8"))
    assert active_restored["release_id"] == "rel-v1"

    # Tamper detection
    tamper_target = rel_root / "rel-v1" / "data" / "sources.json"
    tamper_target.write_text('{"tampered": true}', encoding="utf-8")
    with pytest.raises(ValueError, match="Size mismatch|SHA-256 mismatch"):
        verify_release_directory(rel_root / "rel-v1")
    with pytest.raises(ValueError, match="Size mismatch|SHA-256 mismatch"):
        restore_release("rel-v1", releases_root=rel_root)

    # Path traversal / invalid release_id rejection
    for bad_id in ["../evil", ".staging", "bad/id", ""]:
        with pytest.raises(ValueError, match="Invalid release_id"):
            restore_release(bad_id, releases_root=rel_root)

    # CLI restore invocation against rel-v2
    import subprocess
    import sys

    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "football_engine",
            "restore",
            "--release-id",
            "rel-v2",
            "--releases-root",
            str(rel_root),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert json.loads((rel_root / "active.json").read_text(encoding="utf-8"))["release_id"] == "rel-v2"
