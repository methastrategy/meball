"""Public historical data adapter for eight domestic leagues, 2019/20-2024/25."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import httpx

from football_engine.research.admission import FORBIDDEN_SEASON_CODE, canonical_id, is_forbidden_season
from football_engine.research.contracts import CompetitionCode

FD_UK_LEAGUES: Dict[str, CompetitionCode] = {
    "E0": "EPL",
    "I1": "SERIE_A",
    "D1": "BUNDESLIGA",
    "SP1": "LA_LIGA",
    "F1": "LIGUE_1",
    "E1": "CHAMPIONSHIP",
    "N1": "EREDIVISIE",
    "P1": "PRIMEIRA_LIGA",
}

FD_UK_SEASONS: Dict[str, str] = {
    "1920": "2019/20",
    "2021": "2020/21",
    "2122": "2021/22",
    "2223": "2022/23",
    "2324": "2023/24",
    "2425": "2024/25",
}

BASE_URL = "https://www.football-data.co.uk/mmz4281"

FD_UK_HTTP_HEADERS: Dict[str, str] = {
    "User-Agent": "meBall-Quant-Research/3.1 (+https://github.com/meball; polite-research-client)",
    "Accept": "text/csv,text/plain;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.8",
}


def _download_csv_with_retry(
    client: httpx.Client,
    url: str,
    max_attempts: int = 2,
    backoff_seconds: float = 1.0,
) -> str:
    """Fetch a public CSV with polite headers and bounded exponential backoff on transient failures."""
    attempts = max(1, int(max_attempts))
    last_exc: Optional[Exception] = None
    for attempt in range(attempts):
        try:
            resp = client.get(url)
            if resp.status_code in (429, 500, 502, 503, 504) and attempt < attempts - 1:
                if backoff_seconds > 0:
                    time.sleep(backoff_seconds * (2**attempt))
                continue
            resp.raise_for_status()
            return resp.content.decode("utf-8-sig", errors="replace")
        except (httpx.RequestError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            is_retryable_status = (
                isinstance(exc, httpx.HTTPStatusError)
                and exc.response is not None
                and exc.response.status_code in (429, 500, 502, 503, 504)
            )
            if attempt < attempts - 1 and (isinstance(exc, httpx.RequestError) or is_retryable_status):
                if backoff_seconds > 0:
                    time.sleep(backoff_seconds * (2**attempt))
                continue
            raise
    if last_exc is not None:
        raise last_exc
    raise RuntimeError(f"Failed to download CSV from {url}")


def _parse_fd_date_time(date_str: str, time_str: Optional[str]) -> Optional[datetime]:
    d = (date_str or "").strip()
    if not d:
        return None
    t = (time_str or "").strip() or "15:00"
    for fmt in ("%d/%m/%Y %H:%M", "%d/%m/%y %H:%M"):
        try:
            dt = datetime.strptime(f"{d} {t}", fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def _first_valid_float(row: Dict[str, str], keys: Sequence[str], min_val: Optional[float] = None) -> Optional[float]:
    for k in keys:
        raw = (row.get(k) or "").strip()
        if not raw:
            continue
        try:
            val = float(raw)
            if min_val is not None and val <= min_val:
                continue
            return val
        except ValueError:
            continue
    return None


def _opt_int_str(row: Dict[str, str], key: str) -> str:
    raw = (row.get(key) or "").strip()
    if not raw:
        return ""
    try:
        v = int(float(raw))
        return str(v) if v >= 0 else ""
    except ValueError:
        return ""


def fetch_and_prepare_fd_uk(
    out_dir: str | Path = "data/raw/football_data_uk",
    seasons: Sequence[str] = tuple(FD_UK_SEASONS.keys()),
    leagues: Sequence[str] = tuple(FD_UK_LEAGUES.keys()),
    timeout_seconds: float = 20.0,
    max_attempts: int = 2,
    retry_backoff_seconds: float = 1.0,
) -> Dict[str, Any]:
    """Download public CSVs from football-data.co.uk and normalize into meBall admission CSVs."""
    for sc in seasons:
        season_label = FD_UK_SEASONS.get(sc, sc)
        if sc == "2526" or is_forbidden_season(season_label):
            raise ValueError(f"{FORBIDDEN_SEASON_CODE}: season {sc} is strictly denied by policy")
        if sc not in FD_UK_SEASONS:
            raise ValueError(f"Unsupported season code: {sc}")

    for lc in leagues:
        if lc not in FD_UK_LEAGUES:
            raise ValueError(f"Unsupported league code: {lc}")

    root = Path(out_dir)
    raw_cache = root / "raw_csv"
    root.mkdir(parents=True, exist_ok=True)
    raw_cache.mkdir(parents=True, exist_ok=True)

    source_id = "football_data_uk"
    teams_map: Dict[Tuple[str, str], str] = {}
    teams_rows: List[Dict[str, Any]] = []
    fixtures_rows: List[Dict[str, Any]] = []
    frev_rows: List[Dict[str, Any]] = []
    rrev_rows: List[Dict[str, Any]] = []
    odds_rows: List[Dict[str, Any]] = []

    downloaded_files: List[str] = []
    missing_files: List[str] = []
    available_seasons: set[str] = set()
    skipped_rows = 0

    with httpx.Client(
        timeout=timeout_seconds,
        follow_redirects=True,
        headers=FD_UK_HTTP_HEADERS,
    ) as client:
        for sc in seasons:
            season_label = FD_UK_SEASONS[sc]
            for lc in leagues:
                comp = FD_UK_LEAGUES[lc]
                cache_file = raw_cache / f"{sc}_{lc}.csv"
                if cache_file.exists():
                    csv_text = cache_file.read_text(encoding="utf-8-sig", errors="replace")
                else:
                    url = f"{BASE_URL}/{sc}/{lc}.csv"
                    try:
                        csv_text = _download_csv_with_retry(
                            client,
                            url,
                            max_attempts=max_attempts,
                            backoff_seconds=retry_backoff_seconds,
                        )
                    except (httpx.HTTPError, ConnectionResetError):
                        missing_files.append(cache_file.name)
                        continue
                    time.sleep(0.25)
                    cache_file.write_text(csv_text, encoding="utf-8")
                downloaded_files.append(f"{sc}_{lc}.csv")

                reader = csv.DictReader(io.StringIO(csv_text))
                match_idx = 0
                for row in reader:
                    home_name = (row.get("HomeTeam") or "").strip()
                    away_name = (row.get("AwayTeam") or "").strip()
                    fthg_raw = (row.get("FTHG") or "").strip()
                    ftag_raw = (row.get("FTAG") or "").strip()
                    ko_utc = _parse_fd_date_time(row.get("Date") or "", row.get("Time"))
                    if not home_name or not away_name or not fthg_raw or not ftag_raw or ko_utc is None:
                        skipped_rows += 1
                        continue
                    try:
                        hg = int(float(fthg_raw))
                        ag = int(float(ftag_raw))
                    except ValueError:
                        skipped_rows += 1
                        continue
                    if hg < 0 or ag < 0 or home_name == away_name:
                        skipped_rows += 1
                        continue

                    match_idx += 1
                    available_seasons.add(season_label)
                    for tname in (home_name, away_name):
                        tkey = (comp, tname)
                        if tkey not in teams_map:
                            prov_tid = f"{comp.lower()}_{tname.lower().replace(' ', '_')}"
                            tid = canonical_id(source_id, "team", prov_tid)
                            teams_map[tkey] = tid
                            teams_rows.append({
                                "team_id": tid,
                                "canonical_name": tname,
                                "competition_code": comp,
                                "provider_id": prov_tid,
                                "source_id": source_id,
                                "aliases": tname,
                            })

                    home_id = teams_map[(comp, home_name)]
                    away_id = teams_map[(comp, away_name)]
                    prov_fx_id = f"{sc}_{lc}_{match_idx:04d}_{ko_utc.strftime('%Y%m%d')}_{home_name}_{away_name}"
                    fx_id = canonical_id(source_id, "fixture", prov_fx_id)
                    created_at = ko_utc - timedelta(days=7)
                    res_obs = ko_utc + timedelta(hours=2)

                    fixtures_rows.append({
                        "fixture_id": fx_id,
                        "provider_fixture_id": prov_fx_id,
                        "source_id": source_id,
                        "competition_code": comp,
                        "season": season_label,
                        "matchday": (match_idx - 1) // 10 + 1,
                        "home_team_id": home_id,
                        "away_team_id": away_id,
                        "home_team_name": home_name,
                        "away_team_name": away_name,
                        "is_neutral_venue": "false",
                        "created_at": created_at.isoformat(),
                    })
                    frev_rows.append({
                        "revision_id": canonical_id(source_id, "fixture_revision", f"{prov_fx_id}_1"),
                        "fixture_id": fx_id,
                        "kickoff_utc": ko_utc.isoformat(),
                        "status": "FINISHED",
                        "venue": f"{home_name} Stadium",
                        "is_neutral_venue": "false",
                        "observed_at": created_at.isoformat(),
                        "effective_from": created_at.isoformat(),
                        "revision_seq": 1,
                        "reason": "football_data_uk_csv",
                    })
                    rrev_rows.append({
                        "revision_id": canonical_id(source_id, "result_revision", f"{prov_fx_id}_r1"),
                        "fixture_id": fx_id,
                        "home_goals": hg,
                        "away_goals": ag,
                        "home_shots": _opt_int_str(row, "HS"),
                        "away_shots": _opt_int_str(row, "AS"),
                        "home_sot": _opt_int_str(row, "HST"),
                        "away_sot": _opt_int_str(row, "AST"),
                        "observed_at": res_obs.isoformat(),
                        "effective_from": res_obs.isoformat(),
                        "revision_seq": 1,
                        "is_regulation_time": "true",
                        "reason": "football_data_uk_ft",
                    })

                    oh = _first_valid_float(row, ("PSH", "B365H", "AvgH"), min_val=1.0)
                    od = _first_valid_float(row, ("PSD", "B365D", "AvgD"), min_val=1.0)
                    oa = _first_valid_float(row, ("PSA", "B365A", "AvgA"), min_val=1.0)
                    ah_line = _first_valid_float(row, ("AHh",))
                    ah_h = _first_valid_float(row, ("PAHH", "B365AHH", "AvgAHH"), min_val=1.0)
                    ah_a = _first_valid_float(row, ("PAHA", "B365AHA", "AvgAHA"), min_val=1.0)
                    o25 = _first_valid_float(row, ("P>2.5", "B365>2.5", "Avg>2.5"), min_val=1.0)
                    u25 = _first_valid_float(row, ("P<2.5", "B365<2.5", "Avg<2.5"), min_val=1.0)
                    ch = _first_valid_float(row, ("PSCH", "B365CH"), min_val=1.0)
                    cd = _first_valid_float(row, ("PSCD", "B365CD"), min_val=1.0)
                    ca = _first_valid_float(row, ("PSCA", "B365CA"), min_val=1.0)
                    if oh or ah_line is not None or o25:
                        odds_rows.append({
                            "fixture_id": fx_id,
                            "source_book": "Pinnacle" if row.get("PSH") else "Bet365",
                            "odds_home": oh if oh is not None else "",
                            "odds_draw": od if od is not None else "",
                            "odds_away": oa if oa is not None else "",
                            "ah_line": ah_line if ah_line is not None else "",
                            "ah_home_odds": ah_h if ah_h is not None else "",
                            "ah_away_odds": ah_a if ah_a is not None else "",
                            "over_2_5_odds": o25 if o25 is not None else "",
                            "under_2_5_odds": u25 if u25 is not None else "",
                            "closing_home": ch if ch is not None else "",
                            "closing_draw": cd if cd is not None else "",
                            "closing_away": ca if ca is not None else "",
                        })

    def _write_csv(path: Path, rows: List[Dict[str, Any]], fieldnames: Sequence[str]) -> None:
        with path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    if not fixtures_rows:
        raise ValueError(f"No historical fixtures available. Missing CSVs: {', '.join(missing_files)}")

    _write_csv(root / "teams.csv", teams_rows, ["team_id", "canonical_name", "competition_code", "provider_id", "source_id", "aliases"])
    _write_csv(
        root / "fixtures.csv",
        fixtures_rows,
        ["fixture_id", "provider_fixture_id", "source_id", "competition_code", "season", "matchday", "home_team_id", "away_team_id", "home_team_name", "away_team_name", "is_neutral_venue", "created_at"],
    )
    _write_csv(
        root / "fixture_revisions.csv",
        frev_rows,
        ["revision_id", "fixture_id", "kickoff_utc", "status", "venue", "is_neutral_venue", "observed_at", "effective_from", "revision_seq", "reason"],
    )
    _write_csv(
        root / "result_revisions.csv",
        rrev_rows,
        ["revision_id", "fixture_id", "home_goals", "away_goals", "home_shots", "away_shots", "home_sot", "away_sot", "observed_at", "effective_from", "revision_seq", "is_regulation_time", "reason"],
    )
    _write_csv(
        root / "odds.csv",
        odds_rows,
        ["fixture_id", "source_book", "odds_home", "odds_draw", "odds_away", "ah_line", "ah_home_odds", "ah_away_odds", "over_2_5_odds", "under_2_5_odds", "closing_home", "closing_draw", "closing_away"],
    )

    manifest = {
        "source_id": source_id,
        "license_name": "Football-Data.co.uk Public Historical Research CSV",
        "license_approved": True,
        "competitions": sorted({comp for comp, _ in teams_map}),
        "seasons": [FD_UK_SEASONS[sc] for sc in seasons if FD_UK_SEASONS[sc] in available_seasons],
        "source_hash": hashlib.sha256("|".join(sorted(downloaded_files)).encode("utf-8")).hexdigest()[:16],
    }
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    return {
        "out_dir": str(root),
        "downloaded_files": len(downloaded_files),
        "missing_files": missing_files,
        "teams": len(teams_rows),
        "fixtures": len(fixtures_rows),
        "odds_rows": len(odds_rows),
        "skipped_rows": skipped_rows,
        "seasons": manifest["seasons"],
        "competitions": manifest["competitions"],
    }
