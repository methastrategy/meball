"""Point-in-Time Forecast Engine (D02 Dixon-Coles + Elo, E02 Elo-only, B00 League Prior)."""

from __future__ import annotations

import hashlib
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Literal, Optional, Tuple

import numpy as np

from football_engine.models.dixon_coles import DixonColesModel
from football_engine.models.elo import DynamicEloEngine
from football_engine.research.ahi import compute_ahi_table
from football_engine.research.contracts import (
    CanonicalFixture,
    FixtureRevision,
    ForecastRecord,
    IssuanceMode,
    ResultRevision,
    ScoreDistributionPayload,
)
from football_engine.research.store import ResearchStore

ModelId = Literal["D02", "E02", "B00"]


def _derive_from_matrix(matrix: np.ndarray, tail_mass: float) -> ScoreDistributionPayload:
    grid_size = matrix.shape[0]
    max_goals = grid_size - 1

    prob_home = 0.0
    prob_draw = 0.0
    prob_away = 0.0
    prob_over_2_5 = 0.0
    prob_btts_yes = 0.0
    exp_gd = 0.0

    for x in range(grid_size):
        for y in range(grid_size):
            p = float(matrix[x, y])
            if x > y:
                prob_home += p
            elif x == y:
                prob_draw += p
            else:
                prob_away += p

            if x + y > 2:
                prob_over_2_5 += p
            if x >= 1 and y >= 1:
                prob_btts_yes += p
            exp_gd += p * (x - y)

    # Enforce 1X2 sum within 1e-8
    total_1x2 = prob_home + prob_draw + prob_away
    if total_1x2 > 0:
        prob_home /= total_1x2
        prob_draw /= total_1x2
        prob_away /= total_1x2

    ahi_table = compute_ahi_table(matrix, line_origin="SYNTHETIC_PROXY")

    return ScoreDistributionPayload(
        max_goals=max_goals,
        matrix=[[float(matrix[x, y]) for y in range(grid_size)] for x in range(grid_size)],
        prob_home=float(prob_home),
        prob_draw=float(prob_draw),
        prob_away=float(prob_away),
        prob_over_2_5=float(prob_over_2_5),
        prob_under_2_5=float(max(0.0, 1.0 - prob_over_2_5)),
        prob_btts_yes=float(prob_btts_yes),
        prob_btts_no=float(max(0.0, 1.0 - prob_btts_yes)),
        expected_goal_diff=float(exp_gd),
        tail_mass_truncated=float(max(0.0, tail_mass)),
        ahi_table=ahi_table,
    )


def build_score_distribution(
    lambda_home: float,
    lambda_away: float,
    rho: float = -0.05,
    max_goals: int = 8,
) -> ScoreDistributionPayload:
    """Compute normalized (max_goals+1)x(max_goals+1) Dixon-Coles matrix and derived markets."""
    dc = DixonColesModel(max_goals=max_goals)
    clamped_rho = dc.validate_rho_bounds(lambda_home, lambda_away, rho)
    grid_size = max_goals + 1
    matrix = np.zeros((grid_size, grid_size), dtype=np.float64)

    poiss_h = [math.exp(-lambda_home) * (lambda_home**x) / math.factorial(x) for x in range(grid_size)]
    poiss_a = [math.exp(-lambda_away) * (lambda_away**y) / math.factorial(y) for y in range(grid_size)]

    for x in range(grid_size):
        for y in range(grid_size):
            tau = dc.calculate_tau(x, y, lambda_home, lambda_away, clamped_rho)
            matrix[x, y] = max(0.0, tau * poiss_h[x] * poiss_a[y])

    raw_sum = float(np.sum(matrix))
    tail_mass = max(0.0, 1.0 - raw_sum)
    if raw_sum > 0:
        matrix /= raw_sum

    return _derive_from_matrix(matrix, tail_mass)


class PointInTimeForecaster:
    """Computes leak-free point-in-time forecasts from ResearchStore."""

    def __init__(
        self,
        store: ResearchStore,
        min_matches: int = 5,
        min_coverage: float = 0.50,
        max_goals: int = 8,
    ) -> None:
        self.store = store
        self.min_matches = min_matches
        self.min_coverage = min_coverage
        self.max_goals = max_goals
        self.elo_engine = DynamicEloEngine()
        self._fixtures_by_id: Dict[str, CanonicalFixture] = {
            fx.fixture_id: fx for fx in store.list_fixtures()
        }
        self._manifest_hash = store.input_manifest_hash()

    def _compute_team_state(
        self,
        results: List[ResultRevision],
        fixture_revs: Dict[str, FixtureRevision],
        cutoff_utc: datetime,
    ) -> Tuple[Dict[str, float], Dict[str, float], Dict[str, float], Dict[str, int], float, float]:
        """Compute chronological Elo ratings and time-decayed attack/defense strengths."""
        ratings: Dict[str, float] = {}
        match_counts: Dict[str, int] = {}
        attack_num: Dict[str, float] = {}
        defense_num: Dict[str, float] = {}
        weight_sum: Dict[str, float] = {}

        # Sort deterministically by (observed_at, fixture_id)
        ordered = sorted(results, key=lambda r: (r.observed_at, r.fixture_id))

        total_home_goals = 0.0
        total_away_goals = 0.0
        n_matches = 0
        half_life_days = 180.0

        for res in ordered:
            fx = self._fixtures_by_id.get(res.fixture_id)
            if fx is None:
                continue
            frev = fixture_revs.get(res.fixture_id)
            is_neutral = frev.is_neutral_venue if frev else fx.is_neutral_venue

            h_id = fx.home_team_id
            a_id = fx.away_team_id
            h_rat = ratings.get(h_id, self.elo_engine.default_rating)
            a_rat = ratings.get(a_id, self.elo_engine.default_rating)

            new_h, new_a = self.elo_engine.update_ratings(
                h_rat, a_rat, res.home_goals, res.away_goals, is_neutral_venue=is_neutral
            )
            ratings[h_id] = new_h
            ratings[a_id] = new_a

            match_counts[h_id] = match_counts.get(h_id, 0) + 1
            match_counts[a_id] = match_counts.get(a_id, 0) + 1

            age_days = max(0.0, (cutoff_utc - res.observed_at).total_seconds() / 86400.0)
            w = math.exp(-math.log(2.0) * age_days / half_life_days)

            attack_num[h_id] = attack_num.get(h_id, 0.0) + w * res.home_goals
            defense_num[h_id] = defense_num.get(h_id, 0.0) + w * res.away_goals
            weight_sum[h_id] = weight_sum.get(h_id, 0.0) + w

            attack_num[a_id] = attack_num.get(a_id, 0.0) + w * res.away_goals
            defense_num[a_id] = defense_num.get(a_id, 0.0) + w * res.home_goals
            weight_sum[a_id] = weight_sum.get(a_id, 0.0) + w

            total_home_goals += res.home_goals
            total_away_goals += res.away_goals
            n_matches += 1

        avg_home = (total_home_goals / n_matches) if n_matches > 0 else 1.45
        avg_away = (total_away_goals / n_matches) if n_matches > 0 else 1.15
        avg_goals = 0.5 * (avg_home + avg_away)

        attack_factor: Dict[str, float] = {}
        defense_factor: Dict[str, float] = {}
        shrink_k = 6.0
        for tid, w_tot in weight_sum.items():
            # Empirical Bayes shrinkage toward 1.0
            raw_att = (attack_num[tid] / w_tot) / max(0.2, avg_goals)
            raw_def = (defense_num[tid] / w_tot) / max(0.2, avg_goals)
            alpha = w_tot / (w_tot + shrink_k)
            attack_factor[tid] = max(0.45, min(2.2, alpha * raw_att + (1.0 - alpha) * 1.0))
            defense_factor[tid] = max(0.45, min(2.2, alpha * raw_def + (1.0 - alpha) * 1.0))

        return ratings, attack_factor, defense_factor, match_counts, avg_home, avg_away

    def forecast_fixture(
        self,
        fixture: CanonicalFixture,
        cutoff_utc: datetime,
        mode: IssuanceMode = "HISTORICAL_REPLAY",
        model_id: ModelId = "D02",
        precomputed_results: Optional[List[ResultRevision]] = None,
        precomputed_frev: Optional[Dict[str, FixtureRevision]] = None,
    ) -> ForecastRecord:
        results = (
            precomputed_results
            if precomputed_results is not None
            else self.store.as_of_results(cutoff_utc, mode=mode)
        )
        frev_map = (
            precomputed_frev
            if precomputed_frev is not None
            else self.store.as_of_fixture_revisions(cutoff_utc)
        )
        frev = frev_map.get(fixture.fixture_id)
        is_neutral = frev.is_neutral_venue if frev else fixture.is_neutral_venue

        ratings, att, defs, counts, avg_home, avg_away = self._compute_team_state(
            results, frev_map, cutoff_utc
        )

        home_count = counts.get(fixture.home_team_id, 0)
        away_count = counts.get(fixture.away_team_id, 0)
        coverage = min(
            1.0,
            0.5 * (min(home_count, self.min_matches) / self.min_matches)
            + 0.5 * (min(away_count, self.min_matches) / self.min_matches),
        )

        reason_codes: List[str] = []
        if frev is not None and frev.status == "CANCELLED":
            reason_codes.append("FIXTURE_CANCELLED")
        if home_count < self.min_matches:
            reason_codes.append("COLD_START_HOME")
        if away_count < self.min_matches:
            reason_codes.append("COLD_START_AWAY")
        if coverage < self.min_coverage:
            reason_codes.append("LOW_COVERAGE")

        forecast_id = hashlib.sha256(
            f"{self.store.dataset_version}:{fixture.fixture_id}:{model_id}:{cutoff_utc.isoformat()}".encode("utf-8")
        ).hexdigest()[:16]

        home_elo = ratings.get(fixture.home_team_id, self.elo_engine.default_rating)
        away_elo = ratings.get(fixture.away_team_id, self.elo_engine.default_rating)

        # B00 baseline does not require team history gate unless fixture is cancelled
        if (model_id != "B00" and reason_codes) or ("FIXTURE_CANCELLED" in reason_codes):
            return ForecastRecord(
                forecast_id=f"fc_{forecast_id}",
                fixture_id=fixture.fixture_id,
                dataset_version=self.store.dataset_version,
                model_id=model_id,
                issuance_mode=mode,
                disposition="ABSTAIN",
                calibration_status="UNVALIDATED_RESEARCH",
                data_cutoff_at=cutoff_utc,
                observed_at=cutoff_utc,
                effective_from=cutoff_utc,
                input_manifest_hash=self._manifest_hash,
                home_elo=home_elo,
                away_elo=away_elo,
                lambda_home=None,
                lambda_away=None,
                home_history_count=home_count,
                away_history_count=away_count,
                coverage=coverage,
                reason_codes=reason_codes,
                probabilities=None,
            )

        base_h = avg_home if not is_neutral else 0.5 * (avg_home + avg_away)
        base_a = avg_away if not is_neutral else 0.5 * (avg_home + avg_away)

        if model_id == "B00":
            lam_h = max(0.30, base_h)
            lam_a = max(0.30, base_a)
            rho = 0.0
        elif model_id == "E02":
            h_adv = 0.0 if is_neutral else self.elo_engine.home_advantage
            elo_diff = (home_elo + h_adv - away_elo) / 400.0
            lam_h = max(0.25, min(3.8, base_h * (10.0 ** (0.30 * elo_diff))))
            lam_a = max(0.25, min(3.5, base_a * (10.0 ** (-0.30 * elo_diff))))
            rho = 0.0
        else:  # D02: Dixon-Coles + Elo blend
            h_adv = 0.0 if is_neutral else self.elo_engine.home_advantage
            elo_diff = (home_elo + h_adv - away_elo) / 400.0
            att_h = att.get(fixture.home_team_id, 1.0)
            def_a = defs.get(fixture.away_team_id, 1.0)
            att_a = att.get(fixture.away_team_id, 1.0)
            def_h = defs.get(fixture.home_team_id, 1.0)

            dc_h = base_h * att_h * def_a
            dc_a = base_a * att_a * def_h
            elo_h = base_h * (10.0 ** (0.28 * elo_diff))
            elo_a = base_a * (10.0 ** (-0.28 * elo_diff))

            lam_h = max(0.25, min(3.8, 0.65 * dc_h + 0.35 * elo_h))
            lam_a = max(0.25, min(3.5, 0.65 * dc_a + 0.35 * elo_a))
            rho = -0.06

        dist = build_score_distribution(lam_h, lam_a, rho=rho, max_goals=self.max_goals)
        return ForecastRecord(
            forecast_id=f"fc_{forecast_id}",
            fixture_id=fixture.fixture_id,
            dataset_version=self.store.dataset_version,
            model_id=model_id,
            issuance_mode=mode,
            disposition="AVAILABLE",
            calibration_status="UNVALIDATED_RESEARCH",
            data_cutoff_at=cutoff_utc,
            observed_at=cutoff_utc,
            effective_from=cutoff_utc,
            input_manifest_hash=self._manifest_hash,
            home_elo=home_elo,
            away_elo=away_elo,
            lambda_home=round(lam_h, 4),
            lambda_away=round(lam_a, 4),
            home_history_count=home_count,
            away_history_count=away_count,
            coverage=coverage,
            reason_codes=[],
            probabilities=dist,
        )

    def forecast_all(
        self,
        mode: IssuanceMode = "HISTORICAL_REPLAY",
        model_id: ModelId = "D02",
        cutoff_hours_before_kickoff: float = 1.0,
    ) -> List[ForecastRecord]:
        """Generate point-in-time forecasts for all fixtures in the store."""
        # Use latest known schedule to determine each fixture's kickoff,
        # then evaluate strictly at cutoff_utc = kickoff - cutoff_hours_before_kickoff.
        latest_revs = self.store.as_of_fixture_revisions(datetime(2099, 1, 1, tzinfo=timezone.utc))
        forecasts: List[ForecastRecord] = []
        for fx in self._fixtures_by_id.values():
            frev = latest_revs.get(fx.fixture_id)
            if frev is None:
                continue
            from datetime import timedelta

            cutoff_utc = frev.kickoff_utc - timedelta(hours=cutoff_hours_before_kickoff)
            fc = self.forecast_fixture(
                fx,
                cutoff_utc=cutoff_utc,
                mode=mode,
                model_id=model_id,
            )
            forecasts.append(fc)
        return forecasts
