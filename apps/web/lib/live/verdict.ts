import type { ForecastRecord } from "../research/contracts";
import type { RawProviderMatch } from "./providers";

export type VerdictStatus = "PICK" | "SKIP";

export interface SimpleVerdict1x2 {
  status: VerdictStatus;
  side?: "HOME" | "AWAY" | "DRAW" | "1X" | "X2";
  labelTh: string;
  labelEn: string;
}

export interface SimpleVerdictHandicap {
  status: VerdictStatus;
  side?: "HOME" | "AWAY";
  line?: number;
  labelTh: string;
  labelEn: string;
}

export interface MatchVerdict {
  verdict1x2: SimpleVerdict1x2;
  verdictHandicap: SimpleVerdictHandicap;
  isRecommended: boolean;
  status: "ABSTAIN" | "AVAILABLE";
  reasonCode?: "INSUFFICIENT_COVERAGE" | "NO_ISSUED_FORECAST" | "UNCALIBRATED" | "INVALID_SNAPSHOT" | "POSTPONED";
  forecast?: {
    id: string;
    model: string;
    observed_at: string;
    effective_from: string;
    data_cutoff_at: string;
    home: number;
    draw: number;
    away: number;
    over25: number;
    btts: number;
  };
}

function abstain(reasonCode: NonNullable<MatchVerdict["reasonCode"]>): MatchVerdict {
  return {
    status: "ABSTAIN", reasonCode, isRecommended: false,
    verdict1x2: { status: "SKIP", labelTh: "งดทำนาย", labelEn: "Abstain" },
    verdictHandicap: { status: "SKIP", labelTh: "งดทำนาย", labelEn: "Abstain" },
  };
}

function timestamp(value: string) {
  return typeof value === "string" && /(?:Z|[+-]00:00)$/.test(value) ? Date.parse(value) : NaN;
}

export function computeSilentVerdict(input: RawProviderMatch, record?: ForecastRecord | null): MatchVerdict {
  if (input.status === "POSTPONED") return abstain("POSTPONED");
  if (record?.issuance_mode !== "ISSUED") return abstain("NO_ISSUED_FORECAST");
  if (record.calibration_status !== "CALIBRATED") return abstain("UNCALIBRATED");
  if (record.disposition !== "AVAILABLE" || !(record.coverage >= 0.5 && record.coverage <= 1)
    || !(record.home_history_count >= 5 && record.away_history_count >= 5)) {
    return abstain("INSUFFICIENT_COVERAGE");
  }

  const kickoff = Date.parse(input.kickoffUtc);
  const cutoff = timestamp(record.data_cutoff_at);
  const observed = timestamp(record.observed_at);
  const effective = timestamp(record.effective_from);
  const now = Date.now();
  if (!(cutoff <= observed && observed <= now && observed < kickoff && effective >= cutoff
    && effective < kickoff && effective <= now) || !record.forecast_id || !record.model_id) {
    return abstain("INVALID_SNAPSHOT");
  }

  const dist = record.probabilities;
  if (!dist || !Array.isArray(dist.matrix) || dist.matrix.length !== dist.max_goals + 1) {
    return abstain("INVALID_SNAPSHOT");
  }
  let pH = 0, pD = 0, pA = 0, over25 = 0, btts = 0;
  for (const [x, row] of dist.matrix.entries()) {
    if (!Array.isArray(row) || row.length !== dist.matrix.length) return abstain("INVALID_SNAPSHOT");
    for (const [y, p] of row.entries()) {
      if (!Number.isFinite(p) || p < 0 || p > 1) return abstain("INVALID_SNAPSHOT");
      if (x > y) pH += p;
      else if (x === y) pD += p;
      else pA += p;
      if (x + y > 2.5) over25 += p;
      if (x > 0 && y > 0) btts += p;
    }
  }
  const agrees = (a: number, b: number) => Number.isFinite(b) && Math.abs(a - b) <= 1e-5;
  if (!agrees(pH + pD + pA, 1) || !agrees(pH, dist.prob_home) || !agrees(pD, dist.prob_draw)
    || !agrees(pA, dist.prob_away) || !agrees(over25, dist.prob_over_2_5)
    || !agrees(1 - over25, dist.prob_under_2_5) || !agrees(btts, dist.prob_btts_yes)
    || !agrees(1 - btts, dist.prob_btts_no)) return abstain("INVALID_SNAPSHOT");

  // 1X2 Verdict (High-Confidence Gate: >= 0.62 straight win, or >= 0.74 Double Chance)
  let verdict1x2: SimpleVerdict1x2 = { status: "SKIP", labelTh: "ไม่ผ่านเกณฑ์", labelEn: "Skip" };
  if (pH >= 0.62 && pH > pA) {
    verdict1x2 = {
      status: "PICK",
      side: "HOME",
      labelTh: `${input.homeShort}`,
      labelEn: `${input.homeShort}`,
    };
  } else if (pA >= 0.62 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "AWAY",
      labelTh: `${input.awayShort}`,
      labelEn: `${input.awayShort}`,
    };
  } else if (pH + pD >= 0.74 && pH > pA) {
    verdict1x2 = {
      status: "PICK",
      side: "1X",
      labelTh: `${input.homeShort} (ไม่แพ้)`,
      labelEn: `${input.homeShort} (Win/Draw)`,
    };
  } else if (pA + pD >= 0.74 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "X2",
      labelTh: `${input.awayShort} (ไม่แพ้)`,
      labelEn: `${input.awayShort} (Win/Draw)`,
    };
  }


  // A synthetic fair line cannot be used to settle a historical selection.
  let verdictHandicap: SimpleVerdictHandicap = { status: "SKIP", labelTh: "ไม่มีราคา ณ เวลาทำนาย", labelEn: "No recorded line" };
  const lines = Array.isArray(dist.ahi_table) ? dist.ahi_table.filter(row =>
    (row?.line_origin === "OBSERVED_MARKET" || row?.line_origin === "MANUAL_INPUT")
    && typeof row.line === "number" && Number.isInteger(row.line * 4)) : [];
  if (lines.length === 1) {
    const targetLine = lines[0].line;
    verdictHandicap = { status: "SKIP", labelTh: "ไม่ผ่านเกณฑ์", labelEn: "Below threshold" };
    const matrix = dist.matrix;
    const maxG = dist.max_goals;
    let homeWinProb = 0;
    let awayWinProb = 0;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        const p = matrix[x][y];
        const d = x - y + targetLine;
        if (d > 0.25 + 1e-9) homeWinProb += p;
        else if (Math.abs(d - 0.25) <= 1e-9) homeWinProb += 0.5 * p;
        else if (Math.abs(d + 0.25) <= 1e-9) awayWinProb += 0.5 * p;
        else if (d < -0.25 - 1e-9) awayWinProb += p;
      }
    }

    if (homeWinProb >= 0.56 && homeWinProb > awayWinProb) {
      const isGiving = targetLine < 0;
      const lineTxt = formatLine(targetLine);
      verdictHandicap = {
        status: "PICK",
        side: "HOME",
        line: targetLine,
        labelTh: `${isGiving ? "ต่อ" : targetLine > 0 ? "รอง" : "เสมอ"} ${lineTxt} ${input.homeShort}`,
        labelEn: `${input.homeShort} ${lineTxt}`,
      };
    } else if (awayWinProb >= 0.56 && awayWinProb > homeWinProb) {
      const awayLine = -targetLine;
      const isGiving = awayLine < 0;
      const lineTxt = formatLine(awayLine);
      verdictHandicap = {
        status: "PICK",
        side: "AWAY",
        line: awayLine,
        labelTh: `${isGiving ? "ต่อ" : awayLine > 0 ? "รอง" : "เสมอ"} ${lineTxt} ${input.awayShort}`,
        labelEn: `${input.awayShort} ${lineTxt}`,
      };
    }
  }

  return {
    status: "AVAILABLE",
    forecast: {
      id: record.forecast_id, model: record.model_id,
      observed_at: record.observed_at, effective_from: record.effective_from,
      data_cutoff_at: record.data_cutoff_at,
      home: pH, draw: pD, away: pA, over25, btts,
    },
    verdict1x2, verdictHandicap,
    isRecommended: verdict1x2.status === "PICK" || verdictHandicap.status === "PICK",
  };
}

function formatLine(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}
