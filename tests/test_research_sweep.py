"""Tests for out-of-sample parameter sweep, drawdown math, and report generation."""

from __future__ import annotations

from football_engine.research.admission import generate_synthetic_dataset, ingest_source_directory
from football_engine.research.contracts import PreMatchOddsSnapshot
from football_engine.research.store import ResearchStore
from football_engine.research.sweep import (
    BLEND_WEIGHTS,
    compute_max_drawdown,
    log_linear_blend_1x2,
    run_parameter_sweep,
)


def test_blend_and_drawdown_math() -> None:
    blended = log_linear_blend_1x2((0.60, 0.25, 0.15), (0.50, 0.28, 0.22), w_model=0.40)
    assert abs(sum(blended) - 1.0) < 1e-9
    assert blended[0] > blended[1] > blended[2]

    # Peak = +2.0 -> drops by 2.5 to -0.5 -> max drawdown = 2.5
    dd = compute_max_drawdown([1.0, 1.0, -1.0, -1.0, -0.5, 3.0])
    assert dd == 2.5


def test_run_parameter_sweep_outputs_reports(tmp_path) -> None:
    raw = tmp_path / "raw"
    generate_synthetic_dataset(raw)
    ingest_source_directory(raw, "synth-sweep", research_root=tmp_path / "research")
    store = ResearchStore("synth-sweep", research_root=tmp_path / "research")

    # Inject pre-match odds for synthetic fixtures
    orig_list = store.list_pre_match_odds()
    if not orig_list:
        fixtures = store.list_fixtures()
        fake_odds = {
            fx.fixture_id: PreMatchOddsSnapshot(
                fixture_id=fx.fixture_id,
                odds_home=2.10,
                odds_draw=3.40,
                odds_away=3.60,
            )
            for fx in fixtures
        }
        store.list_pre_match_odds = lambda: fake_odds  # type: ignore[method-assign]

    out_json = tmp_path / "sweep_report.json"
    out_md = tmp_path / "EXPERIMENT_REPORT.md"

    report = run_parameter_sweep(
        store=store,
        experiment_id="exp-synth-sweep",
        out_json=out_json,
        out_md=out_md,
    )

    assert report["n_oos_evaluated"] > 0
    assert len(report["blend_weight_sweep"]) == len(BLEND_WEIGHTS)
    assert report["recommended_w_model"] in BLEND_WEIGHTS
    assert out_json.exists()
    assert out_md.exists()
    md_text = out_md.read_text(encoding="utf-8")
    assert "S02 Blend Weight Grid" in md_text
    assert "Confidence-Only Baseline" in md_text
