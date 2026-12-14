"""Cross-language quantitative parity tests between Python football_engine and TypeScript verdict.ts."""

from __future__ import annotations

import json
import math
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import pytest

from football_engine.normalization.odds import devig_shin
from football_engine.research.calibration import apply_binary_platt, apply_temperature_1x2
from football_engine.research.forecast import (
    LEAGUE_RHO_DEFAULTS,
    build_score_distribution,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
FIXTURES_PATH = REPO_ROOT / "tests" / "fixtures" / "quant_parity.jsonl"
VERDICT_TS_PATH = REPO_ROOT / "apps" / "web" / "lib" / "live" / "verdict.ts"


def _load_cases() -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for line in FIXTURES_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


def _run_ts_verdicts(cases: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("node binary not available for TS parity verification")

    verdict_url = VERDICT_TS_PATH.resolve().as_uri()
    script = (
        "import { registerHooks } from 'node:module';\n"
        "registerHooks({\n"
        "  resolve(specifier, context, nextResolve) {\n"
        "    try { return nextResolve(specifier, context); }\n"
        "    catch (err) {\n"
        "      if (specifier.startsWith('./') && !specifier.endsWith('.ts')) {\n"
        "        return nextResolve(`${specifier}.ts`, context);\n"
        "      }\n"
        "      throw err;\n"
        "    }\n"
        "  },\n"
        "});\n"
        f"const {{ computeSilentVerdict }} = await import({json.dumps(verdict_url)});\n"
        "const chunks = [];\n"
        "for await (const chunk of process.stdin) chunks.push(chunk);\n"
        "const cases = JSON.parse(Buffer.concat(chunks).toString('utf8'));\n"
        "const out = cases.map((c) => computeSilentVerdict(c));\n"
        "process.stdout.write(JSON.stringify(out));\n"
    )
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", script],
        input=json.dumps(cases),
        capture_output=True,
        text=True,
        check=False,
        cwd=str(REPO_ROOT),
    )
    assert proc.returncode == 0, f"Node TS execution failed:\nSTDERR: {proc.stderr}\nSTDOUT: {proc.stdout}"
    return json.loads(proc.stdout)


def _compute_python_reference(case: Dict[str, Any]) -> Dict[str, Any]:
    h_elo = case.get("homeElo")
    a_elo = case.get("awayElo")
    ho = case.get("homeOdds")
    do = case.get("drawOdds")
    ao = case.get("awayOdds")

    has_elo = h_elo is not None and a_elo is not None
    has_odds = (
        isinstance(ho, (int, float))
        and ho > 1.01
        and isinstance(do, (int, float))
        and do > 1.01
        and isinstance(ao, (int, float))
        and ao > 1.01
    )

    if not has_elo and not has_odds:
        return {"dataSource": "ABSTAIN"}

    data_source = "ELO_AND_MARKET" if (has_elo and has_odds) else ("MARKET_ONLY" if has_odds else "ELO_ONLY")

    elo_diff = ((h_elo if h_elo is not None else 1500.0) + 55.0 - (a_elo if a_elo is not None else 1500.0)) / 400.0
    has_full_d03 = any(
        case.get(k) is not None
        for k in ("homeAttack", "homeDefense", "awayAttack", "awayDefense", "baseHomeGoals", "baseAwayGoals")
    )
    if has_full_d03:
        base_h = float(case.get("baseHomeGoals") if case.get("baseHomeGoals") is not None else 1.42)
        base_a = float(case.get("baseAwayGoals") if case.get("baseAwayGoals") is not None else 1.15)
        att_h = float(case.get("homeAttack") if case.get("homeAttack") is not None else 1.0)
        def_h = float(case.get("homeDefense") if case.get("homeDefense") is not None else 1.0)
        att_a = float(case.get("awayAttack") if case.get("awayAttack") is not None else 1.0)
        def_a = float(case.get("awayDefense") if case.get("awayDefense") is not None else 1.0)
        dc_h = base_h * att_h * def_a
        dc_a = base_a * att_a * def_h
        elo_h = base_h * (10.0 ** (0.28 * elo_diff))
        elo_a = base_a * (10.0 ** (-0.28 * elo_diff))
        lam_h = max(0.25, min(3.8, 0.65 * dc_h + 0.35 * elo_h))
        lam_a = max(0.25, min(3.5, 0.65 * dc_a + 0.35 * elo_a))
    else:
        lam_h = max(0.35, min(3.4, 1.42 * (10.0 ** (0.28 * elo_diff))))
        lam_a = max(0.30, min(3.1, 1.15 * (10.0 ** (-0.28 * elo_diff))))
    rho = LEAGUE_RHO_DEFAULTS.get(case.get("leagueCode") or "", -0.05)

    base_dist = build_score_distribution(lam_h, lam_a, rho=rho, max_goals=8)
    model_1x2 = (base_dist.prob_home, base_dist.prob_draw, base_dist.prob_away)

    temp = float(case.get("temperature1x2") if case.get("temperature1x2") is not None else 1.0)
    calibrated = False
    if abs(temp - 1.0) > 1e-6:
        model_1x2 = apply_temperature_1x2(model_1x2, temp)
        calibrated = True

    market_devig = None
    target_1x2 = model_1x2 if calibrated else None

    if has_odds:
        devig = devig_shin({"home": float(ho), "draw": float(do), "away": float(ao)})
        mh = devig.devigged_probabilities["home"]
        md = devig.devigged_probabilities["draw"]
        ma = devig.devigged_probabilities["away"]
        market_devig = {"home": mh, "draw": md, "away": ma}

        if has_elo:
            lh = 0.15 * math.log(max(1e-6, model_1x2[0])) + 0.85 * math.log(max(1e-6, mh))
            ld = 0.15 * math.log(max(1e-6, model_1x2[1])) + 0.85 * math.log(max(1e-6, md))
            la = 0.15 * math.log(max(1e-6, model_1x2[2])) + 0.85 * math.log(max(1e-6, ma))
            m_max = max(lh, ld, la)
            eh, ed, ea = math.exp(lh - m_max), math.exp(ld - m_max), math.exp(la - m_max)
            es = eh + ed + ea
            target_1x2 = (eh / es, ed / es, ea / es)
        else:
            target_1x2 = (mh, md, ma)

    final_dist = (
        build_score_distribution(lam_h, lam_a, rho=rho, max_goals=8, target_1x2_override=target_1x2)
        if target_1x2 is not None
        else base_dist
    )

    over_2_5 = final_dist.prob_over_2_5
    platt_ou = case.get("plattOu25")
    if isinstance(platt_ou, list) and len(platt_ou) == 2:
        over_2_5 = apply_binary_platt(over_2_5, float(platt_ou[0]), float(platt_ou[1]))

    btts = final_dist.prob_btts_yes
    platt_btts = case.get("plattBtts")
    if isinstance(platt_btts, list) and len(platt_btts) == 2:
        btts = apply_binary_platt(btts, float(platt_btts[0]), float(platt_btts[1]))

    value_edge = None
    if has_odds and market_devig is not None:
        sides = [
            ("HOME", final_dist.prob_home, market_devig["home"], float(ho)),
            ("DRAW", final_dist.prob_draw, market_devig["draw"], float(do)),
            ("AWAY", final_dist.prob_away, market_devig["away"], float(ao)),
        ]
        best = max(sides, key=lambda s: s[1] * s[3] - 1.0)
        edge_pct = round((best[1] - best[2]) * 100.0, 2)
        ev_pct = round((best[1] * best[3] - 1.0) * 100.0, 2)
        value_edge = {
            "bestSide": best[0],
            "edgePct": edge_pct,
            "evPct": ev_pct,
            "isPositiveEv": ev_pct >= 2.0 and edge_pct >= 1.0 and best[1] >= 0.35,
        }

    p_h = final_dist.prob_home
    p_d = final_dist.prob_draw
    p_a = final_dist.prob_away
    side_1x2 = None
    if p_h >= 0.62 and p_h > p_a:
        side_1x2 = "HOME"
    elif p_a >= 0.62 and p_a > p_h:
        side_1x2 = "AWAY"
    elif p_h + p_d >= 0.74 and p_h > p_a:
        side_1x2 = "1X"
    elif p_a + p_d >= 0.74 and p_a > p_h:
        side_1x2 = "X2"

    is_high_hit = (
        (side_1x2 == "HOME" and p_h >= 0.70)
        or (side_1x2 == "AWAY" and p_a >= 0.70)
        or (side_1x2 == "1X" and p_h + p_d >= 0.78)
        or (side_1x2 == "X2" and p_a + p_d >= 0.78)
    )
    is_value_ev = bool(value_edge and value_edge["isPositiveEv"])
    if is_high_hit and is_value_ev:
        pick_tag = "BOTH"
    elif is_high_hit:
        pick_tag = "HIGH_HIT"
    elif is_value_ev:
        pick_tag = "VALUE_EV"
    else:
        pick_tag = None

    return {
        "dataSource": data_source,
        "pickTag": pick_tag,
        "lambdaHome": lam_h,
        "lambdaAway": lam_a,
        "probs1x2": {
            "home": final_dist.prob_home,
            "draw": final_dist.prob_draw,
            "away": final_dist.prob_away,
        },
        "marketDevig1x2": market_devig,
        "over25Prob": over_2_5,
        "bttsProb": btts,
        "fairAhiLine": final_dist.fair_ahi_line,
        "valueEdge": value_edge,
    }


def test_python_typescript_quant_parity():
    cases = _load_cases()
    assert len(cases) >= 8
    ts_results = _run_ts_verdicts(cases)
    assert len(ts_results) == len(cases)

    eps = 1e-4

    for case, ts_res in zip(cases, ts_results):
        cid = case["case_id"]
        py_ref = _compute_python_reference(case)
        q = ts_res["quant"]

        assert q["dataSource"] == py_ref["dataSource"], f"[{cid}] dataSource mismatch"

        if py_ref["dataSource"] == "ABSTAIN":
            assert ts_res["isRecommended"] is False
            assert ts_res["pickTag"] is None
            assert ts_res["verdict1x2"]["status"] == "SKIP"
            assert ts_res["verdictHandicap"]["status"] == "SKIP"
            assert q["probs1x2"] is None
            assert q["scoreMatrix6x6"] is None
            assert q["fairAhiLine"] is None
            continue

        assert ts_res["pickTag"] == py_ref["pickTag"], f"[{cid}] pickTag mismatch"

        assert abs(q["lambdaHome"] - py_ref["lambdaHome"]) <= eps, f"[{cid}] lambdaHome drift"
        assert abs(q["lambdaAway"] - py_ref["lambdaAway"]) <= eps, f"[{cid}] lambdaAway drift"

        for k in ("home", "draw", "away"):
            assert abs(q["probs1x2"][k] - py_ref["probs1x2"][k]) <= eps, f"[{cid}] probs1x2.{k} drift"

        prob_sum = q["probs1x2"]["home"] + q["probs1x2"]["draw"] + q["probs1x2"]["away"]
        assert abs(prob_sum - 1.0) <= 1e-5, f"[{cid}] 1X2 sum={prob_sum}"

        if py_ref["marketDevig1x2"] is not None:
            assert q["marketDevig1x2"] is not None
            mkt_sum = q["marketDevig1x2"]["home"] + q["marketDevig1x2"]["draw"] + q["marketDevig1x2"]["away"]
            assert abs(mkt_sum - 1.0) <= 1e-5, f"[{cid}] marketDevig1x2 sum={mkt_sum}"
            for k in ("home", "draw", "away"):
                assert abs(q["marketDevig1x2"][k] - py_ref["marketDevig1x2"][k]) <= eps, (
                    f"[{cid}] marketDevig1x2.{k} drift"
                )
        else:
            assert q["marketDevig1x2"] is None

        assert abs(q["over25Prob"] - py_ref["over25Prob"]) <= eps, f"[{cid}] over25Prob drift"
        assert abs(q["bttsProb"] - py_ref["bttsProb"]) <= eps, f"[{cid}] bttsProb drift"
        assert q["fairAhiLine"] == py_ref["fairAhiLine"], f"[{cid}] fairAhiLine mismatch"

        if py_ref["valueEdge"] is not None:
            assert q["valueEdge"] is not None
            assert q["valueEdge"]["bestSide"] == py_ref["valueEdge"]["bestSide"]
            assert abs(q["valueEdge"]["evPct"] - py_ref["valueEdge"]["evPct"]) <= 0.02
            assert q["valueEdge"]["isPositiveEv"] == py_ref["valueEdge"]["isPositiveEv"]
        else:
            assert q["valueEdge"] is None

        # 6x6 score matrix coherence invariants
        m6 = q["scoreMatrix6x6"]
        assert isinstance(m6, list) and len(m6) == 6
        total_6 = 0.0
        for row in m6:
            assert len(row) == 6
            for cell in row:
                assert cell >= 0.0
                total_6 += cell
        assert abs(total_6 - 1.0) <= 1e-5, f"[{cid}] scoreMatrix6x6 sum={total_6}"
