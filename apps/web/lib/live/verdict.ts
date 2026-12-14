import fs from "node:fs";
import path from "node:path";

export type VerdictStatus = "PICK" | "SKIP";

export type QuantDataSource = "ELO_AND_MARKET" | "MARKET_ONLY" | "ELO_ONLY" | "ABSTAIN";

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

export interface MatchVerdictQuant {
  dataSource: QuantDataSource;
  homeElo: number | null;
  awayElo: number | null;
  lambdaHome: number | null;
  lambdaAway: number | null;
  probs1x2: { home: number; draw: number; away: number } | null;
  marketDevig1x2: { home: number; draw: number; away: number } | null;
  over25Prob: number | null;
  bttsProb: number | null;
  fairAhiLine: number | null;
  scoreMatrix6x6: number[][] | null;
}

export interface MatchVerdict {
  verdict1x2: SimpleVerdict1x2;
  verdictHandicap: SimpleVerdictHandicap;
  isRecommended: boolean;
  quant: MatchVerdictQuant;
}

export interface VerdictInput {
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  leagueCode?: string | null;
  homeElo?: number | null;
  awayElo?: number | null;
  homeOdds?: number | null;
  drawOdds?: number | null;
  awayOdds?: number | null;
  spreadLine?: number | null;
}

export const LEAGUE_RHO_DEFAULTS: Record<string, number> = {
  SERIE_A: -0.07,
  EPL: -0.05,
  BUNDESLIGA: -0.04,
  UCL: -0.055,
  UEL: -0.055,
};

const AHI_QUARTER_LINES: number[] = Array.from({ length: 17 }, (_, i) =>
  Math.round((-2.0 + 0.25 * i) * 100) / 100
);

let cachedEloMap: Map<string, number> | null = null;

function normTeam(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bfc\b|\bcf\b|\bsc\b|\bac\b|\bas\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function loadBundledTeamElos(): Map<string, number> {
  if (cachedEloMap) return cachedEloMap;
  const map = new Map<string, number>();
  const candidates = [
    process.env.MEBALL_RELEASES_ROOT || "",
    path.resolve(process.cwd(), "apps", "web", "data", "releases"),
    path.resolve(process.cwd(), "data", "releases"),
    path.resolve(process.cwd(), "..", "..", "data", "releases"),
  ].filter(Boolean);

  for (const root of candidates) {
    const activePath = path.join(root, "active.json");
    if (!fs.existsSync(activePath)) continue;
    try {
      const ptr = JSON.parse(fs.readFileSync(activePath, "utf-8")) as { release_id?: string };
      if (!ptr.release_id) continue;
      const idxPath = path.join(root, ptr.release_id, "teams", "index.json");
      if (!fs.existsSync(idxPath)) continue;
      const idx = JSON.parse(fs.readFileSync(idxPath, "utf-8")) as {
        teams?: Array<{ canonical_name?: string; current_elo?: number | null }>;
      };
      for (const tm of idx.teams ?? []) {
        if (tm.canonical_name && typeof tm.current_elo === "number") {
          map.set(normTeam(tm.canonical_name), tm.current_elo);
        }
      }
      break;
    } catch {
      continue;
    }
  }
  cachedEloMap = map;
  return map;
}

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function validateRhoBounds(lambdaHome: number, lambdaAway: number, rho: number): number {
  if (lambdaHome <= 1e-4 || lambdaAway <= 1e-4) return 0.0;
  const lowerBound = Math.max(-1.0 / lambdaHome, -1.0 / lambdaAway) + 1e-5;
  const upperBound = Math.min(1.0, 1.0 / (lambdaHome * lambdaAway)) - 1e-5;
  if (lowerBound > upperBound) return 0.0;
  return Math.max(lowerBound, Math.min(upperBound, rho));
}

export function tau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

export function devigShin3Way(
  oh: number,
  od: number,
  oa: number,
  maxIterations = 1000,
  convergenceThreshold = 1e-10
): [number, number, number] {
  const inverseOdds = [1.0 / oh, 1.0 / od, 1.0 / oa];
  const sumInverseOdds = inverseOdds[0] + inverseOdds[1] + inverseOdds[2];

  if (sumInverseOdds <= 1.0001) {
    return [
      inverseOdds[0] / sumInverseOdds,
      inverseOdds[1] / sumInverseOdds,
      inverseOdds[2] / sumInverseOdds,
    ];
  }

  let z = 0.0;
  let delta = Number.POSITIVE_INFINITY;
  let iterations = 0;

  while (delta > convergenceThreshold && iterations < maxIterations) {
    const z0 = z;
    let accum = 0.0;
    for (const io of inverseOdds) {
      accum += Math.sqrt(Math.max(0.0, z * z + (4.0 * (1.0 - z) * io * io) / sumInverseOdds));
    }
    // n = 3 -> denominator = n - 2 = 1.0
    z = accum - 2.0;
    delta = Math.abs(z - z0);
    iterations += 1;
  }

  z = Math.max(0.0, Math.min(0.999, z));

  let probs: number[];
  if (Math.abs(z - 1.0) <= 1e-9) {
    probs = inverseOdds.map((io) => io / sumInverseOdds);
  } else {
    probs = inverseOdds.map(
      (io) =>
        (Math.sqrt(Math.max(0.0, z * z + (4.0 * (1.0 - z) * io * io) / sumInverseOdds)) - z) /
        (2.0 * (1.0 - z))
    );
  }

  const probSum = probs[0] + probs[1] + probs[2];
  if (probSum > 0) {
    return [probs[0] / probSum, probs[1] / probSum, probs[2] / probSum];
  }
  return [1 / 3, 1 / 3, 1 / 3];
}

function computeFairAhiLine(matrix: number[][], maxG: number): number | null {
  let bestLine: number | null = null;
  let bestAbsEr = Number.POSITIVE_INFINITY;
  let bestAbsLine = Number.POSITIVE_INFINITY;

  for (const line of AHI_QUARTER_LINES) {
    let pFw = 0;
    let pHw = 0;
    let pHl = 0;
    let pFl = 0;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        const prob = matrix[x][y];
        if (prob <= 0) continue;
        const diff = x - y + line;
        if (diff > 0.25 + 1e-12) pFw += prob;
        else if (Math.abs(diff - 0.25) <= 1e-12) pHw += prob;
        else if (Math.abs(diff) <= 1e-12) {
          // push
        } else if (Math.abs(diff + 0.25) <= 1e-12) pHl += prob;
        else pFl += prob;
      }
    }
    const er = pFw + 0.5 * pHw - 0.5 * pHl - pFl;
    const absEr = Math.abs(er);
    const absLine = Math.abs(line);
    if (
      absEr < bestAbsEr - 1e-12 ||
      (Math.abs(absEr - bestAbsEr) <= 1e-12 && absLine < bestAbsLine)
    ) {
      bestAbsEr = absEr;
      bestAbsLine = absLine;
      bestLine = line;
    }
  }
  return bestLine;
}

function formatLine(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function round6(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000;
}

export function computeSilentVerdict(input: VerdictInput): MatchVerdict {
  const eloMap =
    typeof input.homeElo === "number" &&
    Number.isFinite(input.homeElo) &&
    typeof input.awayElo === "number" &&
    Number.isFinite(input.awayElo)
      ? null
      : loadBundledTeamElos();

  const hElo =
    typeof input.homeElo === "number" && Number.isFinite(input.homeElo)
      ? input.homeElo
      : eloMap?.get(normTeam(input.homeName)) ?? eloMap?.get(normTeam(input.homeShort)) ?? null;
  const aElo =
    typeof input.awayElo === "number" && Number.isFinite(input.awayElo)
      ? input.awayElo
      : eloMap?.get(normTeam(input.awayName)) ?? eloMap?.get(normTeam(input.awayShort)) ?? null;

  const hasOdds =
    typeof input.homeOdds === "number" &&
    input.homeOdds > 1.01 &&
    typeof input.drawOdds === "number" &&
    input.drawOdds > 1.01 &&
    typeof input.awayOdds === "number" &&
    input.awayOdds > 1.01;

  const hasElo = hElo !== null && aElo !== null;

  // No fabricated predictions if neither historical Elo nor market odds exist
  if (!hasOdds && !hasElo) {
    return {
      verdict1x2: { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" },
      verdictHandicap: { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" },
      isRecommended: false,
      quant: {
        dataSource: "ABSTAIN",
        homeElo: null,
        awayElo: null,
        lambdaHome: null,
        lambdaAway: null,
        probs1x2: null,
        marketDevig1x2: null,
        over25Prob: null,
        bttsProb: null,
        fairAhiLine: null,
        scoreMatrix6x6: null,
      },
    };
  }

  const dataSource: QuantDataSource =
    hasElo && hasOdds ? "ELO_AND_MARKET" : hasOdds ? "MARKET_ONLY" : "ELO_ONLY";

  // Dixon-Coles + Elo + Market Prior (max_goals = 8 -> 9x9 grid, matching Python engine)
  const eloDiff = ((hElo ?? 1500) + 55 - (aElo ?? 1500)) / 400;
  const lamH = Math.max(0.35, Math.min(3.4, 1.42 * Math.pow(10, 0.28 * eloDiff)));
  const lamA = Math.max(0.3, Math.min(3.1, 1.15 * Math.pow(10, -0.28 * eloDiff)));
  const rawRho = (input.leagueCode ? LEAGUE_RHO_DEFAULTS[input.leagueCode] : undefined) ?? -0.05;
  const rho = validateRhoBounds(lamH, lamA, rawRho);

  const maxG = 8;
  const matrix: number[][] = [];
  let sumM = 0;
  for (let x = 0; x <= maxG; x++) {
    const row: number[] = [];
    const ph = (Math.exp(-lamH) * Math.pow(lamH, x)) / factorial(x);
    for (let y = 0; y <= maxG; y++) {
      const pa = (Math.exp(-lamA) * Math.pow(lamA, y)) / factorial(y);
      const p = Math.max(0, tau(x, y, lamH, lamA, rho) * ph * pa);
      row.push(p);
      sumM += p;
    }
    matrix.push(row);
  }

  let pH = 0;
  let pD = 0;
  let pA = 0;
  for (let x = 0; x <= maxG; x++) {
    for (let y = 0; y <= maxG; y++) {
      matrix[x][y] = sumM > 0 ? matrix[x][y] / sumM : 0;
      if (x > y) pH += matrix[x][y];
      else if (x === y) pD += matrix[x][y];
      else pA += matrix[x][y];
    }
  }

  let marketDevig1x2: { home: number; draw: number; away: number } | null = null;

  if (hasOdds && input.homeOdds && input.drawOdds && input.awayOdds) {
    const [mh, md, ma] = devigShin3Way(input.homeOdds, input.drawOdds, input.awayOdds);
    marketDevig1x2 = { home: round6(mh), draw: round6(md), away: round6(ma) };

    if (hasElo) {
      // S02 log-linear blend (40% Elo/DC, 60% Shin de-vigged pre-match prior)
      const lh = 0.4 * Math.log(Math.max(1e-6, pH)) + 0.6 * Math.log(Math.max(1e-6, mh));
      const ld = 0.4 * Math.log(Math.max(1e-6, pD)) + 0.6 * Math.log(Math.max(1e-6, md));
      const la = 0.4 * Math.log(Math.max(1e-6, pA)) + 0.6 * Math.log(Math.max(1e-6, ma));
      const mMax = Math.max(lh, ld, la);
      const eh = Math.exp(lh - mMax);
      const ed = Math.exp(ld - mMax);
      const ea = Math.exp(la - mMax);
      const es = eh + ed + ea;
      pH = eh / es;
      pD = ed / es;
      pA = ea / es;
    } else {
      pH = mh;
      pD = md;
      pA = ma;
    }

    // Rescale matrix cells cleanly to match blended 1X2 (matching _rescale_matrix_1x2 in Python)
    let curH = 0;
    let curD = 0;
    let curA = 0;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        if (x > y) curH += matrix[x][y];
        else if (x === y) curD += matrix[x][y];
        else curA += matrix[x][y];
      }
    }
    const sh = curH > 1e-12 ? pH / curH : 1.0;
    const sd = curD > 1e-12 ? pD / curD : 1.0;
    const sa = curA > 1e-12 ? pA / curA : 1.0;
    let rescaledSum = 0;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        if (x > y) matrix[x][y] *= sh;
        else if (x === y) matrix[x][y] *= sd;
        else matrix[x][y] *= sa;
        rescaledSum += matrix[x][y];
      }
    }
    if (rescaledSum > 0) {
      for (let x = 0; x <= maxG; x++) {
        for (let y = 0; y <= maxG; y++) {
          matrix[x][y] /= rescaledSum;
        }
      }
    }
  }

  // Derive coherent secondary markets directly from the normalized 9x9 matrix
  let over25Prob = 0;
  let bttsProb = 0;
  for (let x = 0; x <= maxG; x++) {
    for (let y = 0; y <= maxG; y++) {
      const p = matrix[x][y];
      if (x + y > 2) over25Prob += p;
      if (x >= 1 && y >= 1) bttsProb += p;
    }
  }
  const fairAhiLine = computeFairAhiLine(matrix, maxG);

  // Extract 6x6 normalized slice (0..5 x 0..5) for Match Inspector display
  let sum6 = 0;
  for (let x = 0; x < 6; x++) {
    for (let y = 0; y < 6; y++) {
      sum6 += matrix[x][y];
    }
  }
  const scoreMatrix6x6: number[][] = Array.from({ length: 6 }, (_, x) =>
    Array.from({ length: 6 }, (_, y) => (sum6 > 0 ? matrix[x][y] / sum6 : 0))
  );

  // 1X2 Verdict (High-Confidence Gate: >= 0.62 straight win, or >= 0.74 Double Chance)
  let verdict1x2: SimpleVerdict1x2 = { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" };
  if (pH >= 0.62 && pH > pA) {
    verdict1x2 = {
      status: "PICK",
      side: "HOME",
      labelTh: `เชียร์ ${input.homeShort}`,
      labelEn: `Back ${input.homeShort}`,
    };
  } else if (pA >= 0.62 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "AWAY",
      labelTh: `เชียร์ ${input.awayShort}`,
      labelEn: `Back ${input.awayShort}`,
    };
  } else if (pH + pD >= 0.74 && pH > pA) {
    verdict1x2 = {
      status: "PICK",
      side: "1X",
      labelTh: `เชียร์ ${input.homeShort} (ไม่แพ้)`,
      labelEn: `${input.homeShort} (Win/Draw)`,
    };
  } else if (pA + pD >= 0.74 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "X2",
      labelTh: `เชียร์ ${input.awayShort} (ไม่แพ้)`,
      labelEn: `${input.awayShort} (Win/Draw)`,
    };
  }

  // Handicap Verdict on market spreadLine (or balanced fair quarter-line)
  let verdictHandicap: SimpleVerdictHandicap = { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" };
  const targetLine =
    typeof input.spreadLine === "number" && Number.isFinite(input.spreadLine)
      ? Math.round(input.spreadLine * 4) / 4
      : fairAhiLine !== null
        ? fairAhiLine
        : pH > pA + 0.15
          ? -0.5
          : pA > pH + 0.15
            ? 0.5
            : 0.0;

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

  return {
    verdict1x2,
    verdictHandicap,
    isRecommended: verdict1x2.status === "PICK" || verdictHandicap.status === "PICK",
    quant: {
      dataSource,
      homeElo: hElo !== null ? Math.round(hElo * 10) / 10 : null,
      awayElo: aElo !== null ? Math.round(aElo * 10) / 10 : null,
      lambdaHome: round6(lamH),
      lambdaAway: round6(lamA),
      probs1x2: { home: round6(pH), draw: round6(pD), away: round6(pA) },
      marketDevig1x2,
      over25Prob: round6(Math.min(1, Math.max(0, over25Prob))),
      bttsProb: round6(Math.min(1, Math.max(0, bttsProb))),
      fairAhiLine,
      scoreMatrix6x6,
    },
  };
}
