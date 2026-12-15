"""Walk-forward Pinnacle AH replay with separate opening and closing cohorts."""

from __future__ import annotations

import json
import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from itertools import groupby
from pathlib import Path

from football_engine.models.dixon_coles import DixonColesModel
from football_engine.research.ah_backtest import (
    LEAGUE_RHO,
    AhModelState,
    PinnacleAhMatch,
    _blend_two_way_probs,
    ah_outcome_probs,
    compute_ah_ev,
    devig_two_way,
    load_pinnacle_ah_matches,
    settle_ah_leg,
)

GRADES = ("FULL_WIN", "HALF_WIN", "PUSH", "HALF_LOSS", "FULL_LOSS")
PROB_KEYS = ("p_fw", "p_hw", "p_push", "p_hl", "p_fl")
PENALTIES = (0, 2, 4, 6)


def rest_days(previous: date | None, current: date) -> int | None:
    if previous is None or previous >= current:
        return None
    return max(2, min(14, (current - previous).days))


def fatigue_flag(home: int | None, away: int | None) -> bool:
    return home is not None and away is not None and (
        (home < 4 and away >= 6) or (away < 4 and home >= 6)
    )


def market_steam(match: PinnacleAhMatch) -> tuple[float | None, float | None]:
    if match.ahch is None or match.ah_line is None:
        return None, None
    if match.ahch != match.ah_line:
        return None, match.ahch - match.ah_line
    if match.pcahh is None or match.pcahh <= 1 or match.pahh is None or match.pahh <= 1:
        return None, None
    return 100 * (1 / match.pcahh - 1 / match.pahh), None


@dataclass
class Metrics:
    predictions: int = 0
    log_loss: float = 0.0
    brier: float = 0.0
    counts: dict[str, int] = field(default_factory=lambda: dict.fromkeys(GRADES, 0))
    pnl: float = 0.0
    clv_sum: float = 0.0
    clv_count: int = 0

    def record(self, probs: dict[str, float], grade: str, pnl: float, clv: float | None, bet: bool):
        actual = GRADES.index(grade)
        self.predictions += 1
        self.log_loss -= math.log(max(probs[PROB_KEYS[actual]], 1e-12))
        self.brier += sum((probs[key] - (i == actual)) ** 2 for i, key in enumerate(PROB_KEYS))
        if bet:
            self.counts[grade] += 1
            self.pnl += pnl
            if clv is not None:
                self.clv_sum += clv
                self.clv_count += 1

    def summary(self) -> dict:
        bets = sum(self.counts.values())
        return {
            "predictions": self.predictions,
            "bets": bets,
            "log_loss": self.log_loss / self.predictions if self.predictions else None,
            "brier": self.brier / self.predictions if self.predictions else None,
            "counts": dict(self.counts),
            "non_loss_pct": 100 * sum(self.counts[g] for g in GRADES[:3]) / bets if bets else None,
            "flat_roi_pct": 100 * self.pnl / bets if bets else None,
            "total_pnl_u": self.pnl,
            "clv_pct": self.clv_sum / self.clv_count if self.clv_count else None,
            "clv_count": self.clv_count,
        }


@dataclass(frozen=True)
class Forecast:
    probs: dict[str, float]
    home: bool
    grade: str
    pnl: float
    clv: float | None

    def record(self, metrics: Metrics, bet: bool = True) -> None:
        metrics.record(self.probs, self.grade, self.pnl, self.clv, bet)


def forecast(matrix, match, line, odds_home, odds_away, *, opening: bool) -> Forecast:
    market_home, market_away = devig_two_way(odds_home, odds_away)
    home = _blend_two_way_probs(ah_outcome_probs(matrix, line), market_home, 0.25)
    away = _blend_two_way_probs(ah_outcome_probs(matrix.T, -line), market_away, 0.25)
    pick_home = compute_ah_ev(home, odds_home) >= compute_ah_ev(away, odds_away)
    if pick_home:
        probs, odds, gf, ga, close = home, odds_home, match.fthg, match.ftag, match.pcahh
    else:
        probs, odds, gf, ga, close = away, odds_away, match.ftag, match.fthg, match.pcaha
    grade, pnl, _ = settle_ah_leg(gf, ga, line if pick_home else -line, odds)
    clv = 100 * (odds / close - 1) if opening and match.ahch == line and close and close > 1 else None
    return Forecast(probs, pick_home, grade, pnl, clv)


def beats_baseline(candidate: dict, baseline: dict) -> bool:
    return (
        candidate["predictions"] == baseline["predictions"] > 0
        and candidate["flat_roi_pct"] is not None
        and baseline["flat_roi_pct"] is not None
        and candidate["log_loss"] < baseline["log_loss"]
        and candidate["flat_roi_pct"] > baseline["flat_roi_pct"]
    )


def run_signal_backtest(raw_csv_dir: Path, warmup_matches: int = 900) -> dict:
    matches = load_pinnacle_ah_matches(raw_csv_dir, require_opening=False)
    if not matches:
        raise ValueError(f"No resolved historical fixtures in {raw_csv_dir}")

    state = AhModelState()
    dc = DixonColesModel(max_goals=8)
    prior_dates: dict[str, date] = {}
    awaiting_results: list[tuple[date, list[PinnacleAhMatch]]] = []
    opening = {str(p): Metrics() for p in PENALTIES}
    folds: dict[str, dict[str, Metrics]] = defaultdict(lambda: {str(p): Metrics() for p in PENALTIES})
    closing = {name: Metrics() for name in ("baseline", "aligned_only", "avoid_reverse")}
    fixtures_seen = rest_available = fatigue = line_moves = price_moves = 0

    for iso, group in groupby(matches, key=lambda m: m.match_date):
        day = date.fromisoformat(iso)
        batch = list(group)
        # CSVs lack final-whistle timestamps. Allow a full intervening calendar
        # day before consuming a result, including very late prior-day kickoffs.
        while awaiting_results and awaiting_results[0][0] < day - timedelta(days=1):
            for match in awaiting_results.pop(0)[1]:
                state.observe(match)

        season = str(day.year if day.month >= 7 else day.year - 1)
        for match in batch:
            rh = rest_days(prior_dates.get(match.home_team), day)
            ra = rest_days(prior_dates.get(match.away_team), day)
            diff = rh - ra if rh is not None and ra is not None else 0
            price_move, line_move = market_steam(match)
            rest_available += rh is not None and ra is not None
            fatigue += fatigue_flag(rh, ra)
            line_moves += line_move is not None
            price_moves += price_move is not None
            line, oh, oa = match.ah_line, match.pahh, match.paha
            if fixtures_seen < warmup_matches or line is None or not oh or not oa or min(oh, oa) <= 1:
                continue
            _, _, lh, la = state.lambdas(match)
            rho = LEAGUE_RHO.get(match.league, -0.05)
            matrix = dc.generate_score_matrix(lh, la, rho=rho)
            base = forecast(matrix, match, line, oh, oa, opening=True)
            for penalty in PENALTIES:
                pick = base
                if penalty and abs(diff) >= 3:
                    scale = 1 - penalty / 100
                    adjusted = dc.generate_score_matrix(
                        lh * (scale if diff < 0 else 1),
                        la * (scale if diff > 0 else 1),
                        rho=rho,
                    )
                    pick = forecast(adjusted, match, line, oh, oa, opening=True)
                pick.record(opening[str(penalty)])
                pick.record(folds[season][str(penalty)])

            ch, ca, close_line = match.pcahh, match.pcaha, match.ahch
            if close_line is not None and ch and ca and min(ch, ca) > 1:
                close_pick = forecast(matrix, match, close_line, ch, ca, opening=False)
                # A smaller home handicap implies stronger home market support.
                move = -line_move if line_move is not None else price_move
                if move is not None:
                    aligned = move if close_pick.home else -move
                    close_pick.record(closing["baseline"])
                    close_pick.record(closing["aligned_only"], bet=aligned > 0)
                    close_pick.record(closing["avoid_reverse"], bet=aligned >= 0)

        for match in batch:
            prior_dates[match.home_team] = prior_dates[match.away_team] = day
        fixtures_seen += len(batch)
        awaiting_results.append((day, batch))

    opening_results = {name: metrics.summary() for name, metrics in opening.items()}
    season_results = {
        season: {name: metrics.summary() for name, metrics in variants.items()}
        for season, variants in sorted(folds.items())
    }
    # Select only on completed earlier seasons, then confirm on the final season.
    confirm_season = max(season_results, default=None)
    development = {str(p): Metrics() for p in PENALTIES}
    for season, variants in folds.items():
        if season == confirm_season:
            continue
        for name, metrics in variants.items():
            total = development[name]
            total.predictions += metrics.predictions
            total.log_loss += metrics.log_loss
            total.pnl += metrics.pnl
            for grade in GRADES:
                total.counts[grade] += metrics.counts[grade]
    development_results = {name: metrics.summary() for name, metrics in development.items()}
    eligible = [
        str(p) for p in PENALTIES[1:]
        if beats_baseline(development_results[str(p)], development_results["0"])
    ]
    selected = min(eligible, key=lambda p: development_results[p]["log_loss"], default=None)
    admitted = (
        selected is not None
        and beats_baseline(season_results[confirm_season][selected], season_results[confirm_season]["0"])
        and beats_baseline(opening_results[selected], opening_results["0"])
    )
    return {
        "coverage": {
            "csv_files": len(list(raw_csv_dir.glob("*.csv"))),
            "resolved_fixtures": len(matches),
            "leagues": sorted({m.league for m in matches}),
            "first_date": matches[0].match_date,
            "last_date": matches[-1].match_date,
            "rest_available": rest_available,
            "fatigue_flagged": fatigue,
            "same_line_price_moves_observed": price_moves,
            "line_moves_observed": line_moves,
            "warmup_matches_minimum": warmup_matches,
        },
        "opening": opening_results,
        "opening_by_season": season_results,
        "steam": {name: metrics.summary() for name, metrics in closing.items()},
        "gate": {
            "rest_confirmation_season": confirm_season,
            "rest_selected_pct": int(selected) if selected is not None else None,
            "rest_admitted": admitted,
            "steam_admitted": False,
        },
    }


def render_markdown(report: dict) -> str:
    coverage, gate = report["coverage"], report["gate"]

    def table(results: dict) -> list[str]:
        rows = [
            "| Variant | Forecasts | Bets | Log loss | Brier | FW/HW/P/HL/FL | Non-loss % | Flat ROI % | CLV % (n) |",
            "|---|---:|---:|---:|---:|---|---:|---:|---:|",
        ]

        def fmt(value: float | None) -> str:
            return f"{value:.8f}" if value is not None else "—"

        for label, row in results.items():
            counts = "/".join(str(row["counts"][grade]) for grade in GRADES)
            rows.append(
                f"| {label} | {row['predictions']} | {row['bets']} | {fmt(row['log_loss'])} | "
                f"{fmt(row['brier'])} | {counts} | {fmt(row['non_loss_pct'])} | "
                f"{fmt(row['flat_roi_pct'])} | {fmt(row['clv_pct'])} ({row['clv_count']}) |"
            )
        return rows

    return "\n".join([
        "# meBall v6 signal experiment", "",
        f"The replay loaded {coverage['resolved_fixtures']:,} resolved fixtures across "
        f"{len(coverage['leagues'])} leagues from {coverage['csv_files']} CSVs "
        f"({coverage['first_date']} to {coverage['last_date']}). "
        f"Both teams had prior fixtures in {coverage['rest_available']:,} rows and "
        f"{coverage['fatigue_flagged']:,} met the fatigue flag. "
        f"Closing coverage included {coverage['same_line_price_moves_observed']:,} same-line price "
        f"observations and {coverage['line_moves_observed']:,} line changes.", "",
        "## Opening odds and rest differential", "",
        "The M3 AH anchor uses 25% Dixon–Coles/Elo/form model weight and 75% de-vigged Pinnacle "
        "opening market weight. Each date is predicted before any same-date updates. Result features "
        "require a full intervening date because the source lacks final-whistle timestamps. "
        "Rest uses the latest strictly earlier fixture, clamped to 2–14 days. The penalty reduces the "
        "short-rest team's scoring rate when the rest differential is at least three days. "
        "Every opening variant uses the same OOS fixtures and stakes one unit on its highest-EV side.", "",
        *table({f"{p}% penalty" if p != "0" else "M3 AH anchored": r for p, r in report["opening"].items()}), "",
        f"Earlier seasons select the lowest-log-loss variant among strict dual-metric improvements. "
        f"The confirmation season begins in July {gate['rest_confirmation_season']}. "
        f"Selected penalty: {gate['rest_selected_pct'] if gate['rest_selected_pct'] is not None else 'none'}. "
        f"Rest admission: {'PASS' if gate['rest_admitted'] else 'FAIL'}.", "",
        *table(report["opening_by_season"].get(gate["rest_confirmation_season"], {})), "",
        "## Closing odds and market steam", "",
        "Steam uses the same-line home implied-probability move or the signed move in the home handicap. "
        "The closing baseline and both filters forecast the same fixtures using closing odds. "
        "Aligned-only bets with the move, while avoid-reverse also allows neutral quotes. "
        "Returns use closing prices. CLV requires an independent later quote, which is unavailable for "
        "the closing cohort. The CSVs have no timestamp to verify when a closing quote was executable. "
        "The filters leave forecast probabilities identical and therefore cannot lower log loss.", "",
        *table(report["steam"]), "",
        "Non-loss includes full wins, half wins and pushes. Log loss and multiclass Brier score use "
        "the selected side's full five-outcome distribution. Opening CLV is captured price divided by "
        "same-line closing price minus one. JSON includes full-precision scores and per-season tables.", "",
        "## Live scoring decision", "",
        f"Rest differential: {'admitted' if gate['rest_admitted'] else 'diagnostic only'}. "
        "Market steam: diagnostic only.", "",
    ])


def main() -> None:
    report = run_signal_backtest(Path("data/raw/football_data_uk/raw_csv"))
    output = Path("data/experiments/v6_signal_report.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    markdown = Path("docs/V6_SIGNAL_EXPERIMENT_REPORT.md")
    markdown.write_text(render_markdown(report), encoding="utf-8")
    print(f"Wrote {output} and {markdown}. Gate: {report['gate']}")


if __name__ == "__main__":
    main()
