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
        f"import {{ computeSilentVerdict }} from {json.dumps(verdict_url)};\n"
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
    lam_h = max(0.35, min(3.4, 1.42 * (10.0 ** (0.28 * elo_diff))))
    lam_a = max(0.30, min(3.1, 1.15 * (10.0 ** (-0.28 * elo_diff))))
    rho = LEAGUE_RHO_DEFAULTS.get(case.get("leagueCode") or "", -0.05)

    base_dist = build_score_distribution(lam_h, lam_a, rho=rho, max_goals=8)

    market_devig = None
    target_1x2 = None

    if has_odds:
        devig = devig_shin({"home": float(ho), "draw": float(do), "away": float(ao)})
        mh = devig.devigged_probabilities["home"]
        md = devig.devigged_probabilities["draw"]
        ma = devig.devigged_probabilities["away"]
        market_devig = {"home": mh, "draw": md, "away": ma}

        if has_elo:
            lh = 0.4 * math.log(max(1e-6, base_dist.prob_home)) + 0.6 * math.log(max(1e-6, mh))
            ld = 0.4 * math.log(max(1e-6, base_dist.prob_draw)) + 0.6 * math.log(max(1e-6, md))
            la = 0.4 * math.log(max(1e-6, base_dist.prob_away)) + 0.6 * math.log(max(1e-6, ma))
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

    return {
        "dataSource": data_source,
        "lambdaHome": lam_h,
        "lambdaAway": lam_a,
        "probs1x2": {
            "home": final_dist.prob_home,
            "draw": final_dist.prob_draw,
            "away": final_dist.prob_away,
        },
        "marketDevig1x2": market_devig,
        "over25Prob": final_dist.prob_over_2_5,
        "bttsProb": final_dist.prob_btts_yes,
        "fairAhiLine": final_dist.fair_ahi_line,
    }


def test_python_typescript_quant_parity():
    cases = _load_cases()
    assert len(cases) >= 5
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
            assert ts_res["verdict1x2"]["status"] == "SKIP"
            assert ts_res["verdictHandicap"]["status"] == "SKIP"
            assert q["probs1x2"] is None
            assert q["scoreMatrix6x6"] is None
            assert q["fairAhiLine"] is None
            continue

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
