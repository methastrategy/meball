"""Unit and integration tests for Asian Handicap 5-outcome grading and Step 3/4/5 simulation."""

from pathlib import Path
import math
import pytest

from football_engine.models.dixon_coles import DixonColesModel
from football_engine.research.ah_backtest import (
    ah_outcome_probs,
    compute_ah_ev,
    load_pinnacle_ah_matches,
    settle_ah_leg,
    simulate_daily_ah_steps,
)


def test_settle_ah_leg_all_five_outcomes() -> None:
    # Quarter-line -0.25 at 1.90: win -> FULL_WIN, draw -> HALF_LOSS, loss -> FULL_LOSS
    assert settle_ah_leg(2, 1, -0.25, 1.90) == ("FULL_WIN", pytest.approx(0.90), pytest.approx(1.90))
    assert settle_ah_leg(1, 1, -0.25, 1.90) == ("HALF_LOSS", pytest.approx(-0.50), pytest.approx(0.50))
    assert settle_ah_leg(0, 1, -0.25, 1.90) == ("FULL_LOSS", pytest.approx(-1.00), pytest.approx(0.00))

    # Quarter-line +0.25 at 1.90: draw -> HALF_WIN
    assert settle_ah_leg(1, 1, 0.25, 1.90) == ("HALF_WIN", pytest.approx(0.45), pytest.approx(1.45))

    # Whole-line 0.0 (DNB): draw -> PUSH
    assert settle_ah_leg(1, 1, 0.0, 1.95) == ("PUSH", pytest.approx(0.0), pytest.approx(1.0))


def test_ah_outcome_probs_sum_to_one_and_ev_math() -> None:
    dc = DixonColesModel(max_goals=8)
    mat = dc.generate_score_matrix(1.65, 1.05, rho=-0.05)
    for line in (-1.0, -0.75, -0.5, -0.25, 0.0, 0.25, 0.5):
        probs = ah_outcome_probs(mat, line)
        total = probs["p_fw"] + probs["p_hw"] + probs["p_push"] + probs["p_hl"] + probs["p_fl"]
        assert math.isclose(total, 1.0, abs_tol=1e-6)
        assert math.isclose(probs["p_non_loss"], 1.0 - probs["p_fl"], abs_tol=1e-6)
    ev = compute_ah_ev({"p_fw": 0.55, "p_hw": 0.10, "p_push": 0.0, "p_hl": 0.05, "p_fl": 0.30}, 2.0)
    assert math.isclose(ev, 0.55 * 1.0 + 0.05 * 1.0 - 0.025 - 0.30, abs_tol=1e-9)


def test_simulate_daily_ah_steps_abstains_and_multiplies_correctly() -> None:
    # 3 legs on 2026-12-14: FW(2.0), HW(1.5 -> 1.25), PUSH(1.0) => mult = 2.50 => pnl = +1.50
    candidates = [
        {"match_date": "2026-12-14", "probs": {"p_non_loss": 0.70}, "step_score": 0.80, "parlay_mult": 2.0},
        {"match_date": "2026-12-14", "probs": {"p_non_loss": 0.68}, "step_score": 0.78, "parlay_mult": 1.25},
        {"match_date": "2026-12-14", "probs": {"p_non_loss": 0.65}, "step_score": 0.75, "parlay_mult": 1.0},
        # 2026-12-15 has only 2 legs -> must ABSTAIN for Step 3, 4, 5
        {"match_date": "2026-12-15", "probs": {"p_non_loss": 0.70}, "step_score": 0.80, "parlay_mult": 1.9},
        {"match_date": "2026-12-15", "probs": {"p_non_loss": 0.70}, "step_score": 0.79, "parlay_mult": 1.9},
    ]
    sim = simulate_daily_ah_steps(candidates, min_non_loss=0.58)
    assert sim["step_3"]["tickets_played"] == 1
    assert sim["step_3"]["days_abstained"] == 1
    assert sim["step_3"]["total_pnl_u"] == pytest.approx(1.50)
    assert sim["step_4"]["tickets_played"] == 0
    assert sim["step_4"]["days_abstained"] == 2


def test_load_pinnacle_ah_matches_real_csv_smoke() -> None:
    raw_dir = Path("data/raw/football_data_uk/raw_csv")
    if not raw_dir.exists():
        pytest.skip("raw_csv not present")
    matches = load_pinnacle_ah_matches(raw_dir)
    assert len(matches) >= 6000
    assert all(m.pahh > 1.0 and m.paha > 1.0 for m in matches)
