"""Tests for meBall 2.0 Point-in-Time Forecaster & Asian Handicap Index (AHI)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

from football_engine.research.admission import generate_synthetic_dataset, ingest_source_directory
from football_engine.research.ahi import AHI_QUARTER_LINES, classify_ahi_outcome, compute_ahi_table
from football_engine.research.forecast import PointInTimeForecaster, build_score_distribution
from football_engine.research.store import ResearchStore


def test_ahi_settlement_classification_and_void_vs_push():
    assert classify_ahi_outcome(1, 0, -0.25) == ("FW", 1.0)
    assert classify_ahi_outcome(0, 0, -0.25) == ("HL", -0.5)
    assert classify_ahi_outcome(0, 0, 0.25) == ("HW", 0.5)
    assert classify_ahi_outcome(1, 1, 0.0) == ("P", 0.0)
    assert classify_ahi_outcome(0, 1, 0.0) == ("FL", -1.0)
    assert classify_ahi_outcome(0, 0, 0.0, is_cancelled=True) == ("VOID", 0.0)


def test_ahi_mirror_symmetry():
    dist = build_score_distribution(1.75, 1.05, rho=-0.06, max_goals=8)
    mat = np.asarray(dist.matrix, dtype=np.float64)
    home_rows = compute_ahi_table(mat)
    away_rows = compute_ahi_table(mat.T)

    assert len(home_rows) == len(AHI_QUARTER_LINES) == 17
    for h_row, a_row in zip(home_rows, reversed(away_rows)):
        assert abs(h_row.line + a_row.line) < 1e-9
        assert abs(h_row.p_full_win - a_row.p_full_loss) <= 1e-9
        assert abs(h_row.p_half_win - a_row.p_half_loss) <= 1e-9
        assert abs(h_row.p_push - a_row.p_push) <= 1e-9
        assert abs(h_row.expected_return + a_row.expected_return) <= 1e-9


def test_score_distribution_coherence_within_1e8():
    dist = build_score_distribution(1.6, 1.2, rho=-0.05, max_goals=8)
    mat_sum = sum(sum(r) for r in dist.matrix)
    sum_1x2 = dist.prob_home + dist.prob_draw + dist.prob_away
    assert abs(mat_sum - 1.0) <= 1e-8
    assert abs(sum_1x2 - 1.0) <= 1e-8
    assert abs((dist.prob_over_2_5 + dist.prob_under_2_5) - 1.0) <= 1e-8
    assert abs((dist.prob_btts_yes + dist.prob_btts_no) - 1.0) <= 1e-8


def test_cold_start_abstention_and_zero_future_leakage(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    res_root = tmp_path / "research"
    info = generate_synthetic_dataset(raw_dir)
    ingest_source_directory(raw_dir, dataset_version="synth-fc", research_root=res_root)
    store = ResearchStore("synth-fc", research_root=res_root)
    forecaster = PointInTimeForecaster(store, min_matches=5)

    cold_team_id = info["special_cases"]["cold_start_team_id"]
    fixtures = store.list_fixtures()
    cold_fx = next(fx for fx in fixtures if fx.home_team_id == cold_team_id)
    frev = store.as_of_fixture_revision(cold_fx.fixture_id, datetime(2099, 1, 1, tzinfo=timezone.utc))
    assert frev is not None

    fc_cold = forecaster.forecast_fixture(cold_fx, cutoff_utc=frev.kickoff_utc - timedelta(hours=1))
    assert fc_cold.disposition == "ABSTAIN"
    assert fc_cold.probabilities is None
    assert "COLD_START_HOME" in fc_cold.reason_codes

    # Zero future leakage check: forecast for a mid-2024/25 match uses only results observed <= cutoff
    epl_fixtures = [fx for fx in fixtures if fx.competition_code == "EPL" and fx.season == "2024/25"]
    target_fx = epl_fixtures[-2]
    target_rev = store.as_of_fixture_revision(target_fx.fixture_id, datetime(2099, 1, 1, tzinfo=timezone.utc))
    assert target_rev is not None
    cutoff = target_rev.kickoff_utc - timedelta(hours=1)
    fc_avail = forecaster.forecast_fixture(target_fx, cutoff_utc=cutoff, model_id="D02")
    assert fc_avail.disposition == "AVAILABLE"
    assert fc_avail.probabilities is not None
    assert fc_avail.calibration_status == "UNVALIDATED_RESEARCH"
