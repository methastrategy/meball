"""Immutable JSON Release Publisher with SHA-256 manifest verification and atomic active.json pointer."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from football_engine.research.admission import ALLOWED_COMPETITIONS
from football_engine.research.contracts import (
    CanonicalFixture,
    CanonicalTeam,
    ExperimentRunSummary,
    FixtureRevision,
    ForecastRecord,
    IssuanceMode,
    ReleaseFileEntry,
    ReleaseManifest,
    ResultRevision,
)
from football_engine.research.forecast import LEAGUE_RHO_DEFAULTS, PointInTimeForecaster
from football_engine.research.store import ResearchStore

BANGKOK_TZ = timezone(timedelta(hours=7))
_VALID_ID_RE = re.compile(r"^[a-zA-Z0-9_-]+$")


def _validate_id(value: str, label: str) -> str:
    if not value or not _VALID_ID_RE.match(value):
        raise ValueError(f"Invalid {label}: {value!r}. Must match ^[a-zA-Z0-9_-]+$.")
    return value


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write_json(root: Path, rel_path: str, payload: Any) -> ReleaseFileEntry:
    target = root / rel_path
    target.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")
    target.write_bytes(raw)
    return ReleaseFileEntry(
        path=rel_path.replace("\\", "/"),
        sha256=_sha256_bytes(raw),
        size_bytes=len(raw),
    )


def verify_release_directory(release_dir: Path) -> ReleaseManifest:
    """Verify manifest.json and every file's SHA-256 hash and size in a release directory."""
    manifest_path = release_dir / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Release manifest missing: {manifest_path}")

    manifest = ReleaseManifest.model_validate_json(manifest_path.read_text(encoding="utf-8"))
    for entry in manifest.files:
        fpath = release_dir / entry.path
        if not fpath.exists():
            raise FileNotFoundError(f"Release file missing: {entry.path}")
        raw = fpath.read_bytes()
        if len(raw) != entry.size_bytes:
            raise ValueError(f"Size mismatch for {entry.path}: expected {entry.size_bytes}, got {len(raw)}")
        actual_hash = _sha256_bytes(raw)
        if actual_hash != entry.sha256:
            raise ValueError(f"SHA-256 mismatch for {entry.path}: expected {entry.sha256}, got {actual_hash}")
    return manifest


def _atomic_write_pointer(releases_root: Path, payload: Dict[str, Any]) -> None:
    pointer_path = releases_root / "active.json"
    tmp_path = releases_root / "active.json.tmp"
    tmp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    os.replace(tmp_path, pointer_path)


def _trained_team_priors(
    forecaster: PointInTimeForecaster,
    fixtures: List[CanonicalFixture],
    latest_frev: Dict[str, FixtureRevision],
    latest_results: Dict[str, ResultRevision],
    now_utc: datetime,
) -> tuple[dict[str, dict[str, float | None]], dict[str, Any]]:
    max_observed_utc = max((max(r.observed_at, r.effective_from) for r in latest_results.values()), default=now_utc)
    final_ratings, final_att, final_def, _, final_avg_home, final_avg_away, final_comp_avgs = (
        forecaster._compute_team_state(
            list(latest_results.values()),
            latest_frev,
            max_observed_utc,
            use_xg_proxy=True,
        )
    )
    home_gd_ema: Dict[str, float] = defaultdict(float)
    away_gd_ema: Dict[str, float] = defaultdict(float)
    sot_diff_ema: Dict[str, float] = defaultdict(float)
    fx_by_id = {fx.fixture_id: fx for fx in fixtures}
    for res_item in sorted(latest_results.values(), key=lambda r: (r.observed_at, r.fixture_id)):
        fx_item = fx_by_id.get(res_item.fixture_id)
        if fx_item is None:
            continue
        gd = float(res_item.home_goals - res_item.away_goals)
        home_gd_ema[fx_item.home_team_id] = 0.85 * home_gd_ema[fx_item.home_team_id] + 0.15 * gd
        away_gd_ema[fx_item.away_team_id] = 0.85 * away_gd_ema[fx_item.away_team_id] + 0.15 * (-gd)
        if res_item.home_sot is not None and res_item.away_sot is not None:
            sot_diff = float(res_item.home_sot - res_item.away_sot)
            sot_diff_ema[fx_item.home_team_id] = 0.85 * sot_diff_ema[fx_item.home_team_id] + 0.15 * sot_diff
            sot_diff_ema[fx_item.away_team_id] = 0.85 * sot_diff_ema[fx_item.away_team_id] + 0.15 * (-sot_diff)

    team_priors = {
        team_id: {
            "current_elo": round(rating, 2),
            "attack_factor": round(final_att[team_id], 4),
            "defense_factor": round(final_def[team_id], 4),
            "home_gd_ema": round(home_gd_ema.get(team_id, 0.0), 4),
            "away_gd_ema": round(away_gd_ema.get(team_id, 0.0), 4),
            "sot_diff_ema": round(sot_diff_ema[team_id], 4) if team_id in sot_diff_ema else None,
        }
        for team_id, rating in final_ratings.items()
    }
    return team_priors, {
        "training_cutoff_at": max_observed_utc.isoformat(),
        "global_avg": {"home": round(final_avg_home, 4), "away": round(final_avg_away, 4)},
        "league_avgs": {
            comp: {"home": round(h_val, 4), "away": round(a_val, 4)}
            for comp, (h_val, a_val) in sorted(final_comp_avgs.items())
        },
    }


def publish_live_priors(
    dataset_version: str,
    release_id: str,
    research_root: str | Path = "data/research",
    releases_root: str | Path = "apps/web/data/releases",
) -> ReleaseManifest:
    """Publish a compact, verified training release alongside full research releases."""
    rel_id = _validate_id(release_id, "release_id")
    root = Path(releases_root) / "live-priors"
    target = root / rel_id
    if target.exists():
        raise FileExistsError(f"Training release already exists: {target}")

    store = ResearchStore(dataset_version=dataset_version, research_root=research_root)
    fixtures = store.list_fixtures()
    teams = store.list_teams()
    now = datetime.now(timezone.utc)
    results = {r.fixture_id: r for r in store.as_of_results(now) if r.effective_from <= now}
    if not results:
        raise ValueError("Live priors require observed results.")
    revisions = {key: rev for key, rev in store.as_of_fixture_revisions(now).items() if rev.effective_from <= now}
    team_priors, model_priors = _trained_team_priors(
        PointInTimeForecaster(store), fixtures, revisions, results, now,
    )
    team_index = [
        {
            "team_id": team.team_id,
            "canonical_name": team.canonical_name,
            "competition_code": team.competition_code,
            **team_priors[team.team_id],
        }
        for team in teams if team.team_id in team_priors
    ]
    staging = root / ".staging" / rel_id
    staging.mkdir(parents=True, exist_ok=False)
    entries = [
        _write_json(staging, "teams/index.json", {"teams": team_index}),
        _write_json(staging, "model/priors.json", {"dataset_version": dataset_version, **model_priors}),
        _write_json(staging, "data/sources.json", store.load_manifest().model_dump(mode="json")),
    ]
    manifest = ReleaseManifest(
        release_id=rel_id,
        schema_version="2.0.0",
        dataset_version=dataset_version,
        experiment_id=None,
        created_at=now,
        issuance_mode="HISTORICAL_REPLAY",
        calibration_status="UNVALIDATED_RESEARCH",
        season_policy_lock="2025/26_DENIED",
        files=entries,
    )
    (staging / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
    verify_release_directory(staging)
    staging.rename(target)
    _atomic_write_pointer(root, {"release_id": rel_id, "dataset_version": dataset_version})
    return manifest


def publish_release(
    dataset_version: str,
    experiment_id: Optional[str] = None,
    release_id: Optional[str] = None,
    mode: IssuanceMode = "HISTORICAL_REPLAY",
    research_root: str | Path = "data/research",
    releases_root: str | Path = "apps/web/data/releases",
) -> ReleaseManifest:
    """Build, verify, and atomically publish an immutable JSON release."""
    store = ResearchStore(dataset_version=dataset_version, research_root=research_root)
    src_manifest = store.load_manifest()
    teams = store.list_teams()
    fixtures = store.list_fixtures()
    quarantine = store.list_quarantine()

    now_utc = datetime.now(timezone.utc)
    rel_id = _validate_id(
        release_id or f"rel-{dataset_version}-{now_utc.strftime('%Y%m%dT%H%M%SZ')}",
        "release_id",
    )

    rel_root = Path(releases_root)
    staging_dir = rel_root / ".staging" / rel_id
    final_dir = rel_root / rel_id
    if staging_dir.exists():
        shutil.rmtree(staging_dir)
    staging_dir.mkdir(parents=True, exist_ok=True)

    # Load experiment summary & forecasts if available, else compute forecasts
    exp_dir = store.dataset_dir / "experiments"
    exp_summary: Optional[ExperimentRunSummary] = None
    forecasts_by_fx: Dict[str, ForecastRecord] = {}

    if experiment_id and (exp_dir / f"{experiment_id}.json").exists():
        exp_summary = ExperimentRunSummary.model_validate_json(
            (exp_dir / f"{experiment_id}.json").read_text(encoding="utf-8")
        )
        fc_file = exp_dir / f"{experiment_id}_forecasts.json"
        if fc_file.exists():
            for item in json.loads(fc_file.read_text(encoding="utf-8")):
                fc = ForecastRecord.model_validate(item)
                forecasts_by_fx[fc.fixture_id] = fc

    forecaster = PointInTimeForecaster(store)
    if not forecasts_by_fx:
        for fc in forecaster.forecast_all(mode=mode, model_id="D02"):
            forecasts_by_fx[fc.fixture_id] = fc

    latest_frev = store.as_of_fixture_revisions(datetime(2099, 1, 1, tzinfo=timezone.utc))
    latest_results = {
        r.fixture_id: r for r in store.as_of_results(datetime(2099, 1, 1, tzinfo=timezone.utc), mode=mode)
    }
    team_priors, model_priors = _trained_team_priors(
        forecaster, fixtures, latest_frev, latest_results, now_utc,
    )
    all_frev_hist = store.list_all_fixture_revisions_grouped()
    all_rrev_hist = store.list_all_result_revisions_grouped()

    entries: List[ReleaseFileEntry] = []

    # 1. Dates index + per-date files (Asia/Bangkok UTC+7)
    by_bangkok_date: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    team_fixtures: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for fx in fixtures:
        frev = latest_frev.get(fx.fixture_id)
        if frev is None:
            continue
        res = latest_results.get(fx.fixture_id)
        fc = forecasts_by_fx.get(fx.fixture_id)

        ko_bkk = frev.kickoff_utc.astimezone(BANGKOK_TZ)
        bkk_date_str = ko_bkk.strftime("%Y-%m-%d")

        summary_card = {
            "fixture_id": fx.fixture_id,
            "competition_code": fx.competition_code,
            "season": fx.season,
            "matchday": fx.matchday,
            "home_team_id": fx.home_team_id,
            "away_team_id": fx.away_team_id,
            "home_team_name": fx.home_team_name,
            "away_team_name": fx.away_team_name,
            "is_neutral_venue": frev.is_neutral_venue,
            "venue": frev.venue,
            "status": frev.status,
            "kickoff_utc": frev.kickoff_utc.isoformat(),
            "kickoff_bangkok": ko_bkk.isoformat(),
            "result": (
                {
                    "home_goals": res.home_goals,
                    "away_goals": res.away_goals,
                    "observed_at": res.observed_at.isoformat(),
                    "revision_seq": res.revision_seq,
                }
                if res
                else None
            ),
            "forecast": (
                {
                    "forecast_id": fc.forecast_id,
                    "model_id": fc.model_id,
                    "issuance_mode": fc.issuance_mode,
                    "disposition": fc.disposition,
                    "calibration_status": fc.calibration_status,
                    "data_cutoff_at": fc.data_cutoff_at.isoformat(),
                    "reason_codes": fc.reason_codes,
                    "prob_home": fc.probabilities.prob_home if fc.probabilities else None,
                    "prob_draw": fc.probabilities.prob_draw if fc.probabilities else None,
                    "prob_away": fc.probabilities.prob_away if fc.probabilities else None,
                    "prob_over_2_5": fc.probabilities.prob_over_2_5 if fc.probabilities else None,
                    "prob_btts_yes": fc.probabilities.prob_btts_yes if fc.probabilities else None,
                }
                if fc
                else None
            ),
        }
        by_bangkok_date[bkk_date_str].append(summary_card)
        team_fixtures[fx.home_team_id].append(summary_card)
        team_fixtures[fx.away_team_id].append(summary_card)

        # 2. Per-fixture full detail
        frev_hist = [r.model_dump(mode="json") for r in all_frev_hist.get(fx.fixture_id, [])]
        rrev_hist = [r.model_dump(mode="json") for r in all_rrev_hist.get(fx.fixture_id, [])]
        fx_detail = {
            "fixture": fx.model_dump(mode="json"),
            "latest_schedule": frev.model_dump(mode="json"),
            "kickoff_bangkok": ko_bkk.isoformat(),
            "latest_result": res.model_dump(mode="json") if res else None,
            "fixture_revisions": frev_hist,
            "result_revisions": rrev_hist,
            "forecast": fc.model_dump(mode="json") if fc else None,
        }
        entries.append(_write_json(staging_dir, f"fixtures/{fx.fixture_id}.json", fx_detail))

    dates_index: List[Dict[str, Any]] = []
    for d_str in sorted(by_bangkok_date.keys(), reverse=True):
        cards = sorted(by_bangkok_date[d_str], key=lambda c: (c["kickoff_utc"], c["fixture_id"]))
        entries.append(
            _write_json(
                staging_dir,
                f"dates/{d_str}.json",
                {"date_bangkok": d_str, "fixtures": cards},
            )
        )
        dates_index.append({
            "date_bangkok": d_str,
            "total": len(cards),
            "available": sum(1 for c in cards if c["forecast"] and c["forecast"]["disposition"] == "AVAILABLE"),
            "abstained": sum(1 for c in cards if c["forecast"] and c["forecast"]["disposition"] == "ABSTAIN"),
            "resolved": sum(1 for c in cards if c["result"] is not None),
        })
    entries.append(_write_json(staging_dir, "dates/index.json", {"dates": dates_index}))

    # 3. Per-team detail
    teams_index: List[Dict[str, Any]] = []
    for tm in teams:
        t_cards = sorted(team_fixtures.get(tm.team_id, []), key=lambda c: c["kickoff_utc"], reverse=True)
        wins = draws = losses = gf = ga = 0
        latest_elo: Optional[float] = None
        for c in t_cards:
            if latest_elo is None and c["fixture_id"] in forecasts_by_fx:
                fc_item = forecasts_by_fx[c["fixture_id"]]
                latest_elo = fc_item.home_elo if c["home_team_id"] == tm.team_id else fc_item.away_elo
            res_c = c["result"]
            if res_c:
                is_home = c["home_team_id"] == tm.team_id
                my_g = res_c["home_goals"] if is_home else res_c["away_goals"]
                opp_g = res_c["away_goals"] if is_home else res_c["home_goals"]
                gf += my_g
                ga += opp_g
                if my_g > opp_g:
                    wins += 1
                elif my_g == opp_g:
                    draws += 1
                else:
                    losses += 1

        prior = team_priors.get(tm.team_id, {
            "current_elo": latest_elo,
            "attack_factor": 1.0,
            "defense_factor": 1.0,
            "home_gd_ema": 0.0,
            "away_gd_ema": 0.0,
            "sot_diff_ema": None,
        })
        team_payload = {
            "team": tm.model_dump(mode="json"),
            **prior,
            "record": {"played": wins + draws + losses, "wins": wins, "draws": draws, "losses": losses, "gf": gf, "ga": ga},
            "fixtures": t_cards,
        }
        entries.append(_write_json(staging_dir, f"teams/{tm.team_id}.json", team_payload))
        teams_index.append({
            "team_id": tm.team_id,
            "canonical_name": tm.canonical_name,
            "competition_code": tm.competition_code,
            **prior,
        })
    entries.append(_write_json(staging_dir, "teams/index.json", {"teams": teams_index}))

    # 4. Experiments
    exp_index: List[Dict[str, Any]] = []
    if exp_dir.exists():
        for p in sorted(exp_dir.glob("*.json")):
            if p.name.endswith("_forecasts.json"):
                continue
            exp_obj = ExperimentRunSummary.model_validate_json(p.read_text(encoding="utf-8"))
            entries.append(_write_json(staging_dir, f"experiments/{exp_obj.experiment_id}.json", exp_obj.model_dump(mode="json")))
            exp_index.append({
                "experiment_id": exp_obj.experiment_id,
                "dataset_version": exp_obj.dataset_version,
                "created_at": exp_obj.created_at.isoformat(),
                "issuance_mode": exp_obj.issuance_mode,
                "resolved": exp_obj.denominator.resolved,
                "abstained": exp_obj.denominator.abstained,
            })
    elif exp_summary is not None:
        entries.append(_write_json(staging_dir, f"experiments/{exp_summary.experiment_id}.json", exp_summary.model_dump(mode="json")))
        exp_index.append({
            "experiment_id": exp_summary.experiment_id,
            "dataset_version": exp_summary.dataset_version,
            "created_at": exp_summary.created_at.isoformat(),
            "issuance_mode": exp_summary.issuance_mode,
            "resolved": exp_summary.denominator.resolved,
            "abstained": exp_summary.denominator.abstained,
        })
    entries.append(_write_json(staging_dir, "experiments/index.json", {"experiments": exp_index}))

    # 5. Performance summary (resolved ledger, calibration bins, abstention audit)
    bins = [{"bin_index": i, "range": f"{i*10}-{(i+1)*10}%", "count": 0, "sum_p": 0.0, "sum_y": 0.0} for i in range(10)]
    abstain_reasons: Dict[str, int] = defaultdict(int)
    abstain_examples: List[Dict[str, Any]] = []
    resolved_ledger: List[Dict[str, Any]] = []

    for fx in fixtures:
        fc = forecasts_by_fx.get(fx.fixture_id)
        frev = latest_frev.get(fx.fixture_id)
        res = latest_results.get(fx.fixture_id)
        if fc is None:
            continue
        if fc.disposition == "ABSTAIN":
            for code in fc.reason_codes:
                abstain_reasons[code] += 1
            if len(abstain_examples) < 20:
                abstain_examples.append({
                    "fixture_id": fx.fixture_id,
                    "match": f"{fx.home_team_name} vs {fx.away_team_name}",
                    "competition_code": fx.competition_code,
                    "reason_codes": fc.reason_codes,
                    "home_history_count": fc.home_history_count,
                    "away_history_count": fc.away_history_count,
                })
            continue
        if fc.disposition == "AVAILABLE" and fc.probabilities and res:
            p_home = fc.probabilities.prob_home
            y_home = 1.0 if res.home_goals > res.away_goals else 0.0
            b_idx = min(9, max(0, int(p_home * 10)))
            bins[b_idx]["count"] += 1
            bins[b_idx]["sum_p"] += p_home
            bins[b_idx]["sum_y"] += y_home
            if len(resolved_ledger) < 50:
                resolved_ledger.append({
                    "fixture_id": fx.fixture_id,
                    "match": f"{fx.home_team_name} vs {fx.away_team_name}",
                    "competition_code": fx.competition_code,
                    "kickoff_utc": frev.kickoff_utc.isoformat() if frev else fx.created_at.isoformat(),
                    "score": f"{res.home_goals}-{res.away_goals}",
                    "prob_home": round(p_home, 4),
                    "prob_draw": round(fc.probabilities.prob_draw, 4),
                    "prob_away": round(fc.probabilities.prob_away, 4),
                })

    cal_bins = [
        {
            "bin": b["range"],
            "count": b["count"],
            "avg_confidence": round(b["sum_p"] / b["count"], 4) if b["count"] else None,
            "empirical_accuracy": round(b["sum_y"] / b["count"], 4) if b["count"] else None,
        }
        for b in bins
    ]
    cal_info = exp_summary.calibration_info if (exp_summary and exp_summary.calibration_info) else None
    cal_status = "CALIBRATED" if cal_info else "UNVALIDATED_RESEARCH"

    perf_payload = {
        "dataset_version": dataset_version,
        "issuance_mode": mode,
        "calibration_status": cal_status,
        "calibration_bins_home_win": cal_bins,
        "abstention_audit": {
            "total_abstained": sum(1 for fc in forecasts_by_fx.values() if fc.disposition == "ABSTAIN"),
            "reason_counts": dict(abstain_reasons),
            "examples": abstain_examples,
        },
        "resolved_ledger": resolved_ledger,
    }
    entries.append(_write_json(staging_dir, "performance/summary.json", perf_payload))

    # 6. Model priors & calibration artifact
    priors_payload = {
        "dataset_version": dataset_version,
        **model_priors,
        "league_rho": LEAGUE_RHO_DEFAULTS,
        "calibration": {
            "temperature_1x2": cal_info.get("temperature_1x2", 1.0) if cal_info else 1.0,
            "binary_params": cal_info.get("binary_params", {}) if cal_info else {},
            "artifact_hash": cal_info.get("artifact_hash") if cal_info else None,
        },
    }
    entries.append(_write_json(staging_dir, "model/priors.json", priors_payload))

    # 7. Data sources & policy status
    sources_payload = {
        "dataset_version": dataset_version,
        "release_id": rel_id,
        "season_policy_lock": "DATA_BLOCKED:SEASON_2025_26_FORBIDDEN",
        "allowed_competitions": sorted(ALLOWED_COMPETITIONS),
        "sources": [src_manifest.model_dump(mode="json")],
        "quarantine_count": len(quarantine),
        "quarantine_records": [q.model_dump(mode="json") for q in quarantine[:100]],
    }
    entries.append(_write_json(staging_dir, "data/sources.json", sources_payload))

    manifest = ReleaseManifest(
        release_id=rel_id,
        schema_version="2.0.0",
        dataset_version=dataset_version,
        experiment_id=experiment_id,
        created_at=now_utc,
        issuance_mode=mode,
        calibration_status=cal_status,
        season_policy_lock="2025/26_DENIED",
        files=entries,
    )
    (staging_dir / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")

    # Verify every staged file hash & size BEFORE promoting
    verify_release_directory(staging_dir)

    if final_dir.exists():
        shutil.rmtree(final_dir)
    shutil.move(str(staging_dir), str(final_dir))

    _atomic_write_pointer(
        rel_root,
        {
            "release_id": rel_id,
            "schema_version": manifest.schema_version,
            "dataset_version": dataset_version,
            "experiment_id": experiment_id,
            "updated_at": now_utc.isoformat(),
        },
    )
    return manifest


def restore_release(release_id: str, releases_root: str | Path = "apps/web/data/releases") -> ReleaseManifest:
    """Validate and atomically switch active.json back to an existing release_id."""
    _validate_id(release_id, "release_id")
    rel_root = Path(releases_root)
    target_dir = rel_root / release_id
    if not target_dir.exists():
        raise FileNotFoundError(f"Release not found: {target_dir}")
    manifest = verify_release_directory(target_dir)
    _atomic_write_pointer(
        rel_root,
        {
            "release_id": manifest.release_id,
            "schema_version": manifest.schema_version,
            "dataset_version": manifest.dataset_version,
            "experiment_id": manifest.experiment_id,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    return manifest
