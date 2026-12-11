"""Tests for D03/S02 models, AHI fair odds/EV, out-of-fold calibration, and selective tiers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from football_engine.research.admission import (
    FORBIDDEN_SEASON_CODE,
    generate_synthetic_dataset,
    ingest_source_directory,
)
from football_engine.research.ahi import (
    compute_ahi_ev,
    compute_ahi_table,
    find_fair_ahi_line,
    settle_ahi_bet,
)
from football_engine.research.backtest import run_walk_forward_backtest, wilson_ci_pct
from football_engine.research.calibration import (
    apply_temperature_1x2,
    build_calibration_artifact,
    fit_temperature_1x2,
)
from football_engine.research.contracts import PreMatchOddsSnapshot
from football_engine.research.football_data_uk import fetch_and_prepare_fd_uk
from football_engine.research.forecast import PointInTimeForecaster, build_score_distribution
from football_engine.research.store import ResearchStore


def test_fd_uk_blocks_2025_26_season(tmp_path) -> None:
    with pytest.raises(ValueError, match=FORBIDDEN_SEASON_CODE):
        fetch_and_prepare_fd_uk(out_dir=tmp_path / "fd", seasons=("2526",), leagues=("E0",))


def test_ahi_fair_decimal_odds_ev_and_settlement() -> None:
    dist = build_score_distribution(1.85, 1.05, rho=-0.05)
    assert dist.fair_ahi_line is not None
    assert dist.prob_dc_1x == pytest.approx(dist.prob_home + dist.prob_draw, abs=1e-8)
    assert dist.prob_over_1_5 >= dist.prob_over_2_5 >= dist.prob_over_3_5

    table = compute_ahi_table(dist.matrix)
    row_m05 = next(r for r in table if abs(r.line + 0.5) < 1e-9)
    assert row_m05.fair_decimal_odds is not None
    assert row_m05.fair_decimal_odds > 1.0
    # At fair odds, EV should be ~0%
    assert abs(compute_ahi_ev(row_m05, row_m05.fair_decimal_odds)) < 0.05

    assert settle_ahi_bet(2, 0, -0.5, 2.0) == pytest.approx(1.0)
    assert settle_ahi_bet(1, 0, -0.75, 2.0) == pytest.approx(0.5)
    assert settle_ahi_bet(1, 1, 0.0, 2.0) == pytest.approx(0.0)
    assert settle_ahi_bet(1, 2, -0.25, 2.0) == pytest.approx(-1.0)
    assert settle_ahi_bet(0, 1, +0.75, 2.0) == pytest.approx(-0.5)
    assert settle_ahi_bet(2, 0, -0.5, 2.0, is_cancelled=True) == pytest.approx(0.0)
    assert find_fair_ahi_line(table) == dist.fair_ahi_line


def test_temperature_scaling_preserves_simplex_and_order() -> None:
    probs = [(0.72, 0.18, 0.10)] * 25 + [(0.20, 0.30, 0.50)] * 25
    actuals = [0] * 20 + [1] * 5 + [2] * 20 + [1] * 5
    t, ece_b, ece_a = fit_temperature_1x2(probs, actuals)
    assert 0.5 <= t <= 3.0
    assert ece_a <= ece_b + 0.015

    cal = apply_temperature_1x2((0.62, 0.24, 0.14), t)
    assert sum(cal) == pytest.approx(1.0, abs=1e-8)
    assert cal[0] > cal[1] > cal[2]

    art = build_calibration_artifact(datetime(2024, 1, 1, tzinfo=timezone.utc), probs, actuals)
    assert len(art.artifact_hash) == 16


def test_s02_never_leaks_closing_odds(tmp_path) -> None:
    raw = tmp_path / "raw"
    generate_synthetic_dataset(raw)
    ingest_source_directory(raw, "synth-leak-check", research_root=tmp_path / "research")
    store = ResearchStore("synth-leak-check", research_root=tmp_path / "research")

    fixtures = store.list_fixtures()
    target = fixtures[-1]
    cutoff = datetime(2025, 4, 1, tzinfo=timezone.utc)

    fc_engine = PointInTimeForecaster(store)
    fc_engine._odds_by_fixture[target.fixture_id] = PreMatchOddsSnapshot(
        fixture_id=target.fixture_id,
        observed_at=cutoff - timedelta(minutes=10),
        effective_from=cutoff - timedelta(minutes=10),
        odds_home=1.80,
        odds_draw=3.60,
        odds_away=4.50,
        ah_line=-0.75,
        closing_home=1.10,
        closing_draw=9.00,
        closing_away=20.00,
    )
    out_a = fc_engine.forecast_fixture(target, cutoff_utc=cutoff, model_id="S02")

    # Mutate closing odds drastically; S02 output must remain bit-for-bit identical
    fc_engine._odds_by_fixture[target.fixture_id] = PreMatchOddsSnapshot(
        fixture_id=target.fixture_id,
        observed_at=cutoff - timedelta(minutes=10),
        effective_from=cutoff - timedelta(minutes=10),
        odds_home=1.80,
        odds_draw=3.60,
        odds_away=4.50,
        ah_line=-0.75,
        closing_home=5.00,
        closing_draw=3.50,
        closing_away=1.60,
    )
    out_b = fc_engine.forecast_fixture(target, cutoff_utc=cutoff, model_id="S02")

    assert out_a.market_anchor_used is True
    assert out_a.probabilities is not None
    market_line = next(row for row in out_a.probabilities.ahi_table if row.line_origin == "OBSERVED_MARKET")
    assert market_line.line == -0.75
    assert sum((market_line.p_full_win, market_line.p_half_win, market_line.p_push,
                market_line.p_half_loss, market_line.p_full_loss)) == pytest.approx(1.0)
    snapshot = fc_engine._odds_by_fixture[target.fixture_id]
    for observed in (None, cutoff + timedelta(seconds=1)):
        fc_engine._odds_by_fixture[target.fixture_id] = snapshot.model_copy(update={"observed_at": observed})
        blocked = fc_engine.forecast_fixture(target, cutoff_utc=cutoff, model_id="S02")
        assert blocked.market_anchor_used is False
        assert blocked.probabilities is not None
        assert all(row.line_origin != "OBSERVED_MARKET" for row in blocked.probabilities.ahi_table)
    assert out_a.probabilities is not None and out_b.probabilities is not None
    assert out_a.probabilities.prob_home == out_b.probabilities.prob_home
    assert out_a.probabilities.prob_draw == out_b.probabilities.prob_draw
    assert out_a.probabilities.prob_away == out_b.probabilities.prob_away


def test_wilson_ci_and_selective_backtest(tmp_path) -> None:
    lo, hi = wilson_ci_pct(80, 100)
    assert 70.0 < lo < 80.0 < hi < 90.0
    assert wilson_ci_pct(0, 0) == (0.0, 0.0)

    raw = tmp_path / "raw"
    generate_synthetic_dataset(raw)
    ingest_source_directory(raw, "synth-bt-check", research_root=tmp_path / "research")
    store = ResearchStore("synth-bt-check", research_root=tmp_path / "research")

    summary, _ = run_walk_forward_backtest(
        store,
        experiment_id="exp-sel-test",
        models=("D03", "S02", "D02", "E02", "B00"),
    )
    assert [m.model_id for m in summary.models] == ["D03", "S02", "D02", "E02", "B00"]
    assert "D03" in summary.confidence_tiers
    assert len(summary.confidence_tiers["D03"]) > 0
