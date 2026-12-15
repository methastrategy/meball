import csv
from datetime import date
from pathlib import Path
from unittest.mock import patch

import pytest

from football_engine.research.ah_backtest import AhModelState, PinnacleAhMatch
from football_engine.research.v6_signal_backtest import (
    beats_baseline,
    fatigue_flag,
    market_steam,
    rest_days,
    run_signal_backtest,
)


def test_rest_and_market_signals():
    today = date(2025, 1, 31)
    assert rest_days(today, today) is None
    assert rest_days(date(2025, 1, 30), today) == 2
    assert rest_days(date(2025, 1, 1), today) == 14
    assert fatigue_flag(3, 6)
    assert fatigue_flag(7, 2)
    assert not fatigue_flag(4, 6)
    assert not fatigue_flag(None, 8)
    args = ("2025-01-31", "E0", "Home", "Away", 0, 0, None, None, -0.25, 2.0, 1.9)
    price, move = market_steam(PinnacleAhMatch(*args, -0.25, 1.8, 2.1))
    assert price == pytest.approx((1 / 1.8 - 1 / 2) * 100)
    assert move is None
    assert market_steam(PinnacleAhMatch(*args, -0.5, 1.8, 2.1)) == (None, -0.25)
    assert market_steam(PinnacleAhMatch(*args, None, None, None)) == (None, None)


def test_walk_forward_groups_dates_and_keeps_closing_odds_out_of_opening_predictions(tmp_path: Path):
    first = ("E0", "01/08/2024", "A", "B", 1, 0, "", "", "", "", "", "")
    second = ("E0", "02/08/2024", "C", "A", 2, 0, 0, 1.9, 2.0, 0, 1.8, 2.1)
    third = ("E0", "03/08/2024", "B", "C", 1, 1, -0.25, 2.1, 1.9, -0.25, 2.1, 1.9)
    fourth = ("E0", "03/08/2024", "A", "D", 3, 2, -0.5, 1.9, 1.9, -0.75, 2.05, 1.8)
    headers = "Div Date HomeTeam AwayTeam FTHG FTAG AHh PAHH PAHA AHCh PCAHH PCAHA".split()

    def write_rows(rows):
        with (tmp_path / "2425_E0.csv").open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(headers)
            writer.writerows(rows)

    calls = []
    original = AhModelState.observe

    def observe(model, match):
        calls.append(match.match_date)
        original(model, match)

    write_rows([fourth, second, third, first])
    with patch.object(AhModelState, "observe", observe):
        report = run_signal_backtest(tmp_path, warmup_matches=0)
    assert calls == ["2024-08-01"]
    assert report["coverage"]["resolved_fixtures"] == 4
    assert report["coverage"]["rest_available"] == 1
    baseline = report["opening"]["0"]
    assert baseline["predictions"] == sum(baseline["counts"].values()) == 3
    assert 0 <= baseline["brier"] <= 2
    assert report["steam"]["baseline"]["predictions"] == 3
    assert report["steam"]["baseline"]["clv_pct"] is None
    assert report["steam"]["avoid_reverse"]["log_loss"] == report["steam"]["baseline"]["log_loss"]
    write_rows([first, fourth[:-3] + (0, 1.01, 5), third, second])
    changed = run_signal_backtest(tmp_path, warmup_matches=0)
    assert [changed["opening"]["0"][metric] for metric in ("log_loss", "brier", "flat_roi_pct")] == [
        baseline[metric] for metric in ("log_loss", "brier", "flat_roi_pct")
    ]


def test_empirical_gate_requires_both_strict_improvements_on_common_predictions():
    base = {"predictions": 10, "log_loss": 1.0, "flat_roi_pct": -2}
    assert not beats_baseline({**base, "flat_roi_pct": 1}, base)
    assert not beats_baseline({**base, "log_loss": 0.9}, base)
    assert not beats_baseline({"predictions": 9, "log_loss": 0.9, "flat_roi_pct": 1}, base)
    assert beats_baseline({**base, "log_loss": 0.9, "flat_roi_pct": 1}, base)
