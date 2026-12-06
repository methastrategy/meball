"""Tests for leak-free Same-Day Group Split walk-forward backtest."""

from __future__ import annotations

import random
from datetime import datetime, timezone
from pathlib import Path

from football_engine.research.admission import generate_synthetic_dataset, ingest_source_directory
from football_engine.research.backtest import run_walk_forward_backtest, same_day_group_splits
from football_engine.research.store import ResearchStore


def test_same_day_group_splits_never_splits_single_day(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    res_root = tmp_path / "research"
    generate_synthetic_dataset(raw_dir)
    ingest_source_directory(raw_dir, dataset_version="synth-wf", research_root=res_root)
    store = ResearchStore("synth-wf", research_root=res_root)

    fixtures = store.list_fixtures()
    revs = store.as_of_fixture_revisions(datetime(2099, 1, 1, tzinfo=timezone.utc))
    pairs = [(fx, revs[fx.fixture_id].kickoff_utc) for fx in fixtures if fx.fixture_id in revs]

    splits_a = same_day_group_splits(pairs)
    shuffled = list(pairs)
    random.Random(42).shuffle(shuffled)
    splits_b = same_day_group_splits(shuffled)

    # Order invariant across same-day shuffles
    assert [d for d, _ in splits_a] == [d for d, _ in splits_b]
    for (_, grp_a), (_, grp_b) in zip(splits_a, splits_b):
        assert [fx.fixture_id for fx, _ in grp_a] == [fx.fixture_id for fx, _ in grp_b]


def test_walk_forward_paired_comparison_and_denominators(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    res_root = tmp_path / "research"
    generate_synthetic_dataset(raw_dir)
    ingest_source_directory(raw_dir, dataset_version="synth-wf2", research_root=res_root)
    store = ResearchStore("synth-wf2", research_root=res_root)

    summary, _ = run_walk_forward_backtest(store, experiment_id="exp-test-1")

    assert summary.split_policy == "same_day_group_walk_forward"
    assert summary.denominator.requested == summary.denominator.eligible
    assert summary.denominator.forecasted + summary.denominator.abstained == summary.denominator.eligible
    assert summary.denominator.abstained > 0
    assert summary.denominator.resolved == summary.denominator.forecasted

    assert [m.model_id for m in summary.models] == ["D02", "E02", "B00"]
    for m in summary.models:
        assert [mkt.market for mkt in m.markets] == ["1X2", "OU_2_5", "BTTS", "AHI_PROXY"]
        for mkt in m.markets:
            assert mkt.n_resolved == summary.denominator.resolved
            assert mkt.log_loss.ci_lower <= mkt.log_loss.value <= mkt.log_loss.ci_upper
            assert mkt.brier_score.ci_lower <= mkt.brier_score.value <= mkt.brier_score.ci_upper
            assert 0.0 <= mkt.ece <= 1.0
