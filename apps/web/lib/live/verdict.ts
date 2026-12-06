import fs from "node:fs";
import path from "node:path";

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
}

export interface VerdictInput {
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  homeOdds?: number | null;
  drawOdds?: number | null;
  awayOdds?: number | null;
  spreadLine?: number | null;
}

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
    path.resolve(process.cwd(), "..", "..", "data", "releases"),
    path.resolve(process.cwd(), "data", "releases"),
    path.resolve(process.cwd(), "apps", "web", "data", "releases"),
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

function tau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

function devigProportional3Way(oh: number, od: number, oa: number): [number, number, number] {
  const qh = 1 / oh;
  const qd = 1 / od;
  const qa = 1 / oa;
  const s = qh + qd + qa;
  return [qh / s, qd / s, qa / s];
}

function formatLine(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export function computeSilentVerdict(input: VerdictInput): MatchVerdict {
  const eloMap = loadBundledTeamElos();
  const hElo = eloMap.get(normTeam(input.homeName)) ?? eloMap.get(normTeam(input.homeShort)) ?? null;
  const aElo = eloMap.get(normTeam(input.awayName)) ?? eloMap.get(normTeam(input.awayShort)) ?? null;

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
    };
  }

  // Silent under-the-hood Dixon-Coles + Elo + Market Prior
  const eloDiff = ((hElo ?? 1500) + 55 - (aElo ?? 1500)) / 400;
  const lamH = Math.max(0.35, Math.min(3.4, 1.42 * Math.pow(10, 0.28 * eloDiff)));
  const lamA = Math.max(0.30, Math.min(3.1, 1.15 * Math.pow(10, -0.28 * eloDiff)));
  const rho = -0.05;

  const maxG = 7;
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

  if (hasOdds && input.homeOdds && input.drawOdds && input.awayOdds) {
    const [mh, md, ma] = devigProportional3Way(input.homeOdds, input.drawOdds, input.awayOdds);
    if (hasElo) {
      // S02 log-linear blend (40% Elo/DC, 60% de-vigged pre-match prior)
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

    // Rescale matrix cells cleanly to match blended 1X2
    const curH = pH > 0 ? matrix.reduce((s, r, x) => s + r.reduce((rs, v, y) => (x > y ? rs + v : rs), 0), 0) : 1;
    const curD = pD > 0 ? matrix.reduce((s, r, x) => s + r.reduce((rs, v, y) => (x === y ? rs + v : rs), 0), 0) : 1;
    const curA = pA > 0 ? matrix.reduce((s, r, x) => s + r.reduce((rs, v, y) => (x < y ? rs + v : rs), 0), 0) : 1;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        if (x > y && curH > 0) matrix[x][y] *= pH / curH;
        else if (x === y && curD > 0) matrix[x][y] *= pD / curD;
        else if (x < y && curA > 0) matrix[x][y] *= pA / curA;
      }
    }
  }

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
  };
}
