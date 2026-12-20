import fs from "node:fs";
import path from "node:path";
import { getCachedRollingElos } from "./rollingElo";

export type VerdictStatus = "PICK" | "SKIP";

export type PickTag = "HIGH_HIT" | "VALUE_EV" | "BOTH" | null;

export type QuantDataSource = "ELO_AND_MARKET" | "MARKET_ONLY" | "ELO_ONLY" | "ABSTAIN";

export const BLEND_W_MODEL = 0.15;
export const BLEND_W_MARKET = 0.85;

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

export interface SimpleVerdictOverUnder {
  status: VerdictStatus;
  side?: "OVER_2_5" | "UNDER_2_5";
  labelTh: string;
  labelEn: string;
}

export interface OverUnderQuantSummary {
  line: 2.5;
  side: "OVER_2_5" | "UNDER_2_5";
  odds: number | null;
  modelProb: number;
  marketProb: number | null;
  evPct: number | null;
}

export interface DecisionReason {
  code: string;
  labelTh: string;
  labelEn: string;
  tone: "POSITIVE" | "NEUTRAL" | "WARNING";
}

export interface KellySuggestion {
  market: "HDP" | "1X2" | "OU";
  pickLabelTh: string;
  pickLabelEn: string;
  decimalOdds: number;
  modelProb: number;
  evPct: number;
  quarterKellyPct: number;
  suggestedUnits: number;
}

export type MarketStatus = "FULL_MARKET" | "PARTIAL_MARKET" | "AWAITING_ODDS";

export interface ValueEdgeSummary {
  bestSide: "HOME" | "DRAW" | "AWAY" | null;
  modelProb: number | null;
  marketProb: number | null;
  decimalOdds: number | null;
  edgePct: number | null;
  evPct: number | null;
  isPositiveEv: boolean;
}

export interface HandicapQuantSummary {
  line: number;
  side: "HOME" | "AWAY";
  odds: number | null;
  pFullWin: number;
  pHalfWin: number;
  pPush: number;
  pHalfLoss: number;
  pFullLoss: number;
  nonLossProb: number;
  effectiveWinProb: number;
  evPct: number | null;
  stepScore: number;
  isMarketLine: boolean;
}

export interface MatchVerdictQuant {
  dataSource: QuantDataSource;
  calibrated: boolean;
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
  valueEdge: ValueEdgeSummary | null;
  handicapQuant?: HandicapQuantSummary | null;
  overUnderQuant?: OverUnderQuantSummary | null;
}

export interface MatchVerdict {
  verdict1x2: SimpleVerdict1x2;
  verdictHandicap: SimpleVerdictHandicap;
  verdictOverUnder?: SimpleVerdictOverUnder;
  isRecommended: boolean;
  pickTag: PickTag;
  marketStatus?: MarketStatus;
  decisionReasons?: DecisionReason[];
  kellySuggestion?: KellySuggestion | null;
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
  homeAttack?: number | null;
  homeDefense?: number | null;
  awayAttack?: number | null;
  awayDefense?: number | null;
  homeVenueGdEma?: number | null;
  awayVenueGdEma?: number | null;
  homeSotDiffEma?: number | null;
  awaySotDiffEma?: number | null;
  baseHomeGoals?: number | null;
  baseAwayGoals?: number | null;
  temperature1x2?: number | null;
  plattOu25?: [number, number] | null;
  plattBtts?: [number, number] | null;
  homeOdds?: number | null;
  drawOdds?: number | null;
  awayOdds?: number | null;
  spreadLine?: number | null;
  spreadHomeOdds?: number | null;
  spreadAwayOdds?: number | null;
  totalLine?: number | null;
  over25Odds?: number | null;
  under25Odds?: number | null;
  restDays?: { home: number; away: number };
  steamHomeHdpPct?: number;
  asOfUtc?: string | null;
}

export const LEAGUE_RHO_DEFAULTS: Record<string, number> = {
  SERIE_A: -0.07,
  EPL: -0.05,
  E1: -0.055,
  FA_CUP: -0.055,
  EFL_CUP: -0.055,
  BUNDESLIGA: -0.04,
  LA_LIGA: -0.055,
  COPA_DEL_REY: -0.055,
  LIGUE_1: -0.06,
  N1: -0.05,
  P1: -0.055,
  THAI_L1: -0.05,
  J1: -0.045,
  K1: -0.05,
  MLS: -0.04,
  UCL: -0.055,
  UEL: -0.055,
  UECL: -0.055,
};

const AHI_QUARTER_LINES: number[] = Array.from({ length: 17 }, (_, i) =>
  Math.round((-2.0 + 0.25 * i) * 100) / 100
);

interface TeamPrior {
  elo: number;
  attack: number;
  defense: number;
  homeGdEma: number;
  awayGdEma: number;
  sotDiffEma: number;
}

interface ModelPriors {
  trainingCutoffAt: string | null;
  globalAvg: { home: number; away: number };
  leagueAvgs: Record<string, { home: number; away: number }>;
  calibration: {
    temperature1x2: number;
    binaryParams: {
      OU_2_5?: [number, number];
      BTTS?: [number, number];
    };
  };
}

let cachedTeamPriors: Map<string, TeamPrior> | null = null;
let cachedModelPriors: ModelPriors | null = null;

function normTeam(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bfc\b|\bcf\b|\bsc\b|\bac\b|\bas\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function loadBundledPriors(): {
  teams: Map<string, TeamPrior>;
  model: ModelPriors | null;
} {
  if (cachedTeamPriors) {
    return { teams: cachedTeamPriors, model: cachedModelPriors };
  }
  const map = new Map<string, TeamPrior>();
  let modelPriors: ModelPriors | null = null;
  const candidates = [
    process.env.MEBALL_RELEASES_ROOT || "",
    path.resolve(process.cwd(), "apps", "web", "data", "releases"),
    path.resolve(process.cwd(), "data", "releases"),
    path.resolve(process.cwd(), "..", "..", "data", "releases"),
  ].filter(Boolean).flatMap((root) => [path.join(root, "live-priors"), root]);

  for (const root of candidates) {
    const activePath = path.join(root, "active.json");
    if (!fs.existsSync(activePath)) continue;
    try {
      const ptr = JSON.parse(fs.readFileSync(activePath, "utf-8")) as { release_id?: string };
      if (!ptr.release_id) continue;
      const idxPath = path.join(root, ptr.release_id, "teams", "index.json");
      if (!fs.existsSync(idxPath)) continue;
      const idx = JSON.parse(fs.readFileSync(idxPath, "utf-8")) as {
        teams?: Array<{
          canonical_name?: string;
          current_elo?: number | null;
          attack_factor?: number | null;
          defense_factor?: number | null;
          home_gd_ema?: number | null;
          away_gd_ema?: number | null;
          sot_diff_ema?: number | null;
        }>;
      };
      for (const tm of idx.teams ?? []) {
        if (tm.canonical_name && typeof tm.current_elo === "number") {
          map.set(normTeam(tm.canonical_name), {
            elo: tm.current_elo,
            attack: typeof tm.attack_factor === "number" ? tm.attack_factor : 1.0,
            defense: typeof tm.defense_factor === "number" ? tm.defense_factor : 1.0,
            homeGdEma: typeof tm.home_gd_ema === "number" ? tm.home_gd_ema : 0.0,
            awayGdEma: typeof tm.away_gd_ema === "number" ? tm.away_gd_ema : 0.0,
            sotDiffEma: typeof tm.sot_diff_ema === "number" ? tm.sot_diff_ema : 0.0,
          });
        }
      }
      const priorsPath = path.join(root, ptr.release_id, "model", "priors.json");
      if (fs.existsSync(priorsPath)) {
        const rawPriors = JSON.parse(fs.readFileSync(priorsPath, "utf-8")) as {
          global_avg?: { home?: number; away?: number };
          training_cutoff_at?: string;
          league_avgs?: Record<string, { home: number; away: number }>;
          calibration?: {
            temperature_1x2?: number;
            binary_params?: Record<string, [number, number]>;
          };
        };
        modelPriors = {
          trainingCutoffAt: rawPriors.training_cutoff_at ?? null,
          globalAvg: {
            home: typeof rawPriors.global_avg?.home === "number" ? rawPriors.global_avg.home : 1.45,
            away: typeof rawPriors.global_avg?.away === "number" ? rawPriors.global_avg.away : 1.15,
          },
          leagueAvgs: rawPriors.league_avgs ?? {},
          calibration: {
            temperature1x2:
              typeof rawPriors.calibration?.temperature_1x2 === "number"
                ? rawPriors.calibration.temperature_1x2
                : 1.0,
            binaryParams: {
              OU_2_5: rawPriors.calibration?.binary_params?.OU_2_5,
              BTTS: rawPriors.calibration?.binary_params?.BTTS,
            },
          },
        };
      }
      break;
    } catch {
      continue;
    }
  }
  cachedTeamPriors = map;
  cachedModelPriors = modelPriors;
  return { teams: map, model: modelPriors };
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

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function applyTemperature1x2(
  probs: [number, number, number],
  temperature: number,
  eps = 1e-12
): [number, number, number] {
  const t = Math.max(0.25, Math.min(5.0, temperature));
  if (Math.abs(t - 1.0) < 1e-6) {
    const s = probs[0] + probs[1] + probs[2];
    return s > 0 ? [probs[0] / s, probs[1] / s, probs[2] / s] : [1 / 3, 1 / 3, 1 / 3];
  }
  const logits = probs.map((p) => Math.log(Math.max(eps, p)) / t);
  const m = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - m));
  const s = exps[0] + exps[1] + exps[2];
  return [exps[0] / s, exps[1] / s, exps[2] / s];
}

export function applyBinaryPlatt(p: number, a: number, b: number, eps = 1e-12): number {
  const pc = Math.min(1.0 - eps, Math.max(eps, p));
  const logit = Math.log(pc / (1.0 - pc));
  const z = Math.max(-30.0, Math.min(30.0, a * logit + b));
  return 1.0 / (1.0 + Math.exp(-z));
}

export function computeSilentVerdict(input: VerdictInput): MatchVerdict {
  const hasExplicitElo =
    typeof input.homeElo === "number" &&
    Number.isFinite(input.homeElo) &&
    typeof input.awayElo === "number" &&
    Number.isFinite(input.awayElo);

  const stored = hasExplicitElo ? null : loadBundledPriors();
  const trainingCutoff = stored?.model?.trainingCutoffAt;
  const bundled = trainingCutoff && input.asOfUtc && Date.parse(input.asOfUtc) <= Date.parse(trainingCutoff)
    ? null : stored;
  const hNorm = normTeam(input.homeName);
  const hShortNorm = normTeam(input.homeShort);
  const aNorm = normTeam(input.awayName);
  const aShortNorm = normTeam(input.awayShort);

  const hPrior = bundled
    ? bundled.teams.get(hNorm) ?? bundled.teams.get(hShortNorm) ?? null
    : null;
  const aPrior = bundled
    ? bundled.teams.get(aNorm) ?? bundled.teams.get(aShortNorm) ?? null
    : null;

  let rollingElos: Map<string, number> | null = null;
  if (!hasExplicitElo && bundled) {
    const baseElos = new Map<string, number>();
    bundled.teams.forEach((prior, key) => {
      baseElos.set(key, prior.elo);
    });
    rollingElos = getCachedRollingElos(baseElos, input.asOfUtc, trainingCutoff);
  }

  const hElo = hasExplicitElo
    ? (input.homeElo as number)
    : rollingElos?.get(hNorm) ?? rollingElos?.get(hShortNorm) ?? hPrior?.elo ?? null;
  const aElo = hasExplicitElo
    ? (input.awayElo as number)
    : rollingElos?.get(aNorm) ?? rollingElos?.get(aShortNorm) ?? aPrior?.elo ?? null;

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
      verdictHandicap: { status: "SKIP", labelTh: "รอราคาตลาด", labelEn: "Awaiting Odds" },
      verdictOverUnder: { status: "SKIP", labelTh: "รอราคาตลาด", labelEn: "Awaiting Odds" },
      isRecommended: false,
      pickTag: null,
      marketStatus: "AWAITING_ODDS",
      decisionReasons: [
        {
          code: "ABSTAIN_NO_DATA",
          labelTh: "ยังไม่มีทั้งค่าพลัง Elo และราคาตลาดจาก API (งดออกทรรศนะ)",
          labelEn: "Neither Elo priors nor market odds available (Abstained)",
          tone: "WARNING",
        },
      ],
      kellySuggestion: null,
      quant: {
        dataSource: "ABSTAIN",
        calibrated: false,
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
        valueEdge: null,
        handicapQuant: null,
        overUnderQuant: null,
      },
    };
  }

  const dataSource: QuantDataSource =
    hasElo && hasOdds ? "ELO_AND_MARKET" : hasOdds ? "MARKET_ONLY" : "ELO_ONLY";

  const hasExplicitAttackDefense =
    typeof input.homeAttack === "number" ||
    typeof input.homeDefense === "number" ||
    typeof input.awayAttack === "number" ||
    typeof input.awayDefense === "number" ||
    typeof input.baseHomeGoals === "number" ||
    typeof input.baseAwayGoals === "number";

  const useFullD03 = hasExplicitAttackDefense || (hPrior !== null && aPrior !== null);
  const researchLeagueCodes: Record<string, string> = { E1: "CHAMPIONSHIP", N1: "EREDIVISIE", P1: "PRIMEIRA_LIGA" };
  const leagueCode = input.leagueCode && (researchLeagueCodes[input.leagueCode] ?? input.leagueCode);
  const leagueAvg =
    leagueCode && bundled?.model?.leagueAvgs[leagueCode]
      ? bundled.model.leagueAvgs[leagueCode]
      : bundled?.model?.globalAvg;

  const baseH =
    input.baseHomeGoals === null
      ? 1.42
      : typeof input.baseHomeGoals === "number" && Number.isFinite(input.baseHomeGoals)
        ? input.baseHomeGoals
        : leagueAvg?.home ?? 1.42;
  const baseA =
    input.baseAwayGoals === null
      ? 1.15
      : typeof input.baseAwayGoals === "number" && Number.isFinite(input.baseAwayGoals)
        ? input.baseAwayGoals
        : leagueAvg?.away ?? 1.15;

  const attH =
    typeof input.homeAttack === "number" && Number.isFinite(input.homeAttack)
      ? input.homeAttack
      : hPrior?.attack ?? 1.0;
  const defH =
    typeof input.homeDefense === "number" && Number.isFinite(input.homeDefense)
      ? input.homeDefense
      : hPrior?.defense ?? 1.0;
  const attA =
    typeof input.awayAttack === "number" && Number.isFinite(input.awayAttack)
      ? input.awayAttack
      : aPrior?.attack ?? 1.0;
  const defA =
    typeof input.awayDefense === "number" && Number.isFinite(input.awayDefense)
      ? input.awayDefense
      : aPrior?.defense ?? 1.0;

  // Dixon-Coles + Elo + Attack/Defense (max_goals = 8 -> 9x9 grid, matching Python D03/S02)
  const eloDiff = ((hElo ?? 1500) + 55 - (aElo ?? 1500)) / 400;
  let lamH: number;
  let lamA: number;
  if (useFullD03) {
    const dcH = baseH * attH * defA;
    const dcA = baseA * attA * defH;
    const eloH = baseH * Math.pow(10, 0.28 * eloDiff);
    const eloA = baseA * Math.pow(10, -0.28 * eloDiff);
    lamH = Math.max(0.25, Math.min(3.8, 0.65 * dcH + 0.35 * eloH));
    lamA = Math.max(0.25, Math.min(3.5, 0.65 * dcA + 0.35 * eloA));
  } else {
    lamH = Math.max(0.35, Math.min(3.4, 1.42 * Math.pow(10, 0.28 * eloDiff)));
    lamA = Math.max(0.3, Math.min(3.1, 1.15 * Math.pow(10, -0.28 * eloDiff)));
  }

  // Venue-split Goal-Diff & SoT form residual (M2_DC_FORM_SOT)
  const hVenueGd =
    typeof input.homeVenueGdEma === "number" && Number.isFinite(input.homeVenueGdEma)
      ? input.homeVenueGdEma
      : hPrior?.homeGdEma ?? null;
  const aVenueGd =
    typeof input.awayVenueGdEma === "number" && Number.isFinite(input.awayVenueGdEma)
      ? input.awayVenueGdEma
      : aPrior?.awayGdEma ?? null;
  const hSotDiff =
    typeof input.homeSotDiffEma === "number" && Number.isFinite(input.homeSotDiffEma)
      ? input.homeSotDiffEma
      : hPrior?.sotDiffEma ?? null;
  const aSotDiff =
    typeof input.awaySotDiffEma === "number" && Number.isFinite(input.awaySotDiffEma)
      ? input.awaySotDiffEma
      : aPrior?.sotDiffEma ?? null;

  if (hVenueGd !== null || aVenueGd !== null || hSotDiff !== null || aSotDiff !== null) {
    const formAdj =
      0.06 * ((hVenueGd ?? 0) - (aVenueGd ?? 0)) +
      0.025 * ((hSotDiff ?? 0) - (aSotDiff ?? 0));
    const formScale = Math.exp(Math.max(-0.28, Math.min(0.28, formAdj)));
    lamH = Math.max(0.25, Math.min(4.2, lamH * formScale));
    lamA = Math.max(0.25, Math.min(4.2, lamA / formScale));
  }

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

  const temp1x2 =
    input.temperature1x2 === null
      ? 1.0
      : typeof input.temperature1x2 === "number" && Number.isFinite(input.temperature1x2)
        ? input.temperature1x2
        : bundled?.model?.calibration.temperature1x2 ?? 1.0;

  let calibrated = false;
  if (Math.abs(temp1x2 - 1.0) > 1e-6) {
    [pH, pD, pA] = applyTemperature1x2([pH, pD, pA], temp1x2);
    calibrated = true;
  }

  let marketDevig1x2: { home: number; draw: number; away: number } | null = null;
  let rawMarketProbs: [number, number, number] | null = null;

  if (hasOdds && input.homeOdds && input.drawOdds && input.awayOdds) {
    const [mh, md, ma] = devigShin3Way(input.homeOdds, input.drawOdds, input.awayOdds);
    rawMarketProbs = [mh, md, ma];
    marketDevig1x2 = { home: round6(mh), draw: round6(md), away: round6(ma) };

    if (hasElo) {
      // S02 log-linear blend (sweep-optimal 15% calibrated Elo/DC, 85% Shin de-vigged pre-match prior)
      const lh = BLEND_W_MODEL * Math.log(Math.max(1e-6, pH)) + BLEND_W_MARKET * Math.log(Math.max(1e-6, mh));
      const ld = BLEND_W_MODEL * Math.log(Math.max(1e-6, pD)) + BLEND_W_MARKET * Math.log(Math.max(1e-6, md));
      const la = BLEND_W_MODEL * Math.log(Math.max(1e-6, pA)) + BLEND_W_MARKET * Math.log(Math.max(1e-6, ma));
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
  }

  if (calibrated || (hasOdds && input.homeOdds && input.drawOdds && input.awayOdds)) {
    // Rescale matrix cells cleanly to match calibrated/blended 1X2 (matching _rescale_matrix_1x2 in Python)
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

  const plattOu =
    input.plattOu25 === null ? undefined : input.plattOu25 ?? bundled?.model?.calibration.binaryParams.OU_2_5;
  if (plattOu && plattOu.length === 2) {
    over25Prob = applyBinaryPlatt(over25Prob, plattOu[0], plattOu[1]);
    calibrated = true;
  }
  const plattBtts =
    input.plattBtts === null ? undefined : input.plattBtts ?? bundled?.model?.calibration.binaryParams.BTTS;
  if (plattBtts && plattBtts.length === 2) {
    bttsProb = applyBinaryPlatt(bttsProb, plattBtts[0], plattBtts[1]);
    calibrated = true;
  }

  const fairAhiLine = computeFairAhiLine(matrix, maxG);

  let valueEdge: ValueEdgeSummary | null = null;
  if (hasOdds && rawMarketProbs && input.homeOdds && input.drawOdds && input.awayOdds) {
    const sides: Array<{
      side: "HOME" | "DRAW" | "AWAY";
      model: number;
      market: number;
      odds: number;
    }> = [
      { side: "HOME", model: pH, market: rawMarketProbs[0], odds: input.homeOdds },
      { side: "DRAW", model: pD, market: rawMarketProbs[1], odds: input.drawOdds },
      { side: "AWAY", model: pA, market: rawMarketProbs[2], odds: input.awayOdds },
    ];
    let best = sides[0];
    let bestEv = best.model * best.odds - 1.0;
    for (let i = 1; i < sides.length; i++) {
      const ev = sides[i].model * sides[i].odds - 1.0;
      if (ev > bestEv) {
        best = sides[i];
        bestEv = ev;
      }
    }
    const edgePct = round2((best.model - best.market) * 100);
    const evPct = round2(bestEv * 100);
    valueEdge = {
      bestSide: best.side,
      modelProb: round6(best.model),
      marketProb: round6(best.market),
      decimalOdds: round2(best.odds),
      edgePct,
      evPct,
      isPositiveEv: evPct >= 2.0 && edgePct >= 1.0 && best.model >= 0.35,
    };
  }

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
      labelTh: `1 ${input.homeShort}`,
      labelEn: `1 ${input.homeShort}`,
    };
  } else if (pA >= 0.62 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "AWAY",
      labelTh: `2 ${input.awayShort}`,
      labelEn: `2 ${input.awayShort}`,
    };
  } else if (pH + pD >= 0.74 && pH > pA) {
    verdict1x2 = {
      status: "PICK",
      side: "1X",
      labelTh: `1X ${input.homeShort}`,
      labelEn: `1X ${input.homeShort}`,
    };
  } else if (pA + pD >= 0.74 && pA > pH) {
    verdict1x2 = {
      status: "PICK",
      side: "X2",
      labelTh: `X2 ${input.awayShort}`,
      labelEn: `X2 ${input.awayShort}`,
    };
  }

  // Handicap Verdict & 5-Outcome AH Quant Analysis (Phase 1 M3/M4 formula)
  const hasMarketLine = typeof input.spreadLine === "number" && Number.isFinite(input.spreadLine);
  const baseLine = hasMarketLine
    ? Math.round((input.spreadLine as number) * 4) / 4
    : fairAhiLine !== null
      ? fairAhiLine
      : pH > pA + 0.15
        ? -0.5
        : pA > pH + 0.15
          ? 0.5
          : 0.0;

  const hasSpreadOdds =
    hasMarketLine &&
    typeof input.spreadHomeOdds === "number" &&
    input.spreadHomeOdds > 1.01 &&
    typeof input.spreadAwayOdds === "number" &&
    input.spreadAwayOdds > 1.01;
  let mktAhHome = 0.5;
  let mktAhAway = 0.5;
  if (hasSpreadOdds) {
    const ih = 1.0 / (input.spreadHomeOdds as number);
    const ia = 1.0 / (input.spreadAwayOdds as number);
    mktAhHome = ih / (ih + ia);
    mktAhAway = ia / (ih + ia);
  }

  function evaluateAhSide(
    side: "HOME" | "AWAY",
    lineForSide: number,
    odds: number | null,
    mktWinProb: number | null
  ): HandicapQuantSummary {
    let pFw = 0;
    let pHw = 0;
    let pPush = 0;
    let pHl = 0;
    let pFl = 0;
    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        const p = matrix[x][y];
        const d = (side === "HOME" ? x - y : y - x) + lineForSide;
        if (d > 0.25 + 1e-9) pFw += p;
        else if (Math.abs(d - 0.25) <= 1e-9) pHw += p;
        else if (Math.abs(d) <= 1e-9) pPush += p;
        else if (Math.abs(d + 0.25) <= 1e-9) pHl += p;
        else pFl += p;
      }
    }

    if (mktWinProb !== null) {
      const wM = 0.25;
      const nonPush = Math.max(1e-9, 1.0 - pPush);
      const modelCondWin = (pFw + 0.5 * pHw) / nonPush;
      const blendedCond = wM * modelCondWin + (1.0 - wM) * mktWinProb;
      const scaleW = modelCondWin > 1e-6 ? blendedCond / modelCondWin : 1.0;
      const scaleL = 1.0 - modelCondWin > 1e-6 ? (1.0 - blendedCond) / (1.0 - modelCondWin) : 1.0;
      pFw *= scaleW;
      pHw *= scaleW;
      pHl *= scaleL;
      pFl *= scaleL;
      const tot = pFw + pHw + pPush + pHl + pFl;
      if (tot > 0) {
        pFw /= tot;
        pHw /= tot;
        pPush /= tot;
        pHl /= tot;
        pFl /= tot;
      }
    }

    const nonLossProb = 1.0 - pFl;
    const effectiveWinProb = pFw + 0.5 * pHw;
    const evRaw =
      odds !== null && odds > 1.01
        ? pFw * (odds - 1.0) + 0.5 * pHw * (odds - 1.0) - 0.5 * pHl - pFl
        : null;
    const evClamped = evRaw !== null ? Math.max(-0.05, Math.min(0.15, evRaw)) : 0.0;
    const stepScore =
      0.45 * nonLossProb + 0.35 * effectiveWinProb + 0.20 * ((evClamped + 0.05) / 0.20);

    return {
      line: lineForSide,
      side,
      odds: odds !== null ? round2(odds) : null,
      pFullWin: round6(pFw),
      pHalfWin: round6(pHw),
      pPush: round6(pPush),
      pHalfLoss: round6(pHl),
      pFullLoss: round6(pFl),
      nonLossProb: round6(nonLossProb),
      effectiveWinProb: round6(effectiveWinProb),
      evPct: evRaw !== null ? round2(evRaw * 100) : null,
      stepScore: round6(stepScore),
      isMarketLine: hasMarketLine,
    };
  }

  let bestAh: HandicapQuantSummary | null = null;
  if (hasMarketLine && hasSpreadOdds) {
    const hCand = evaluateAhSide(
      "HOME",
      baseLine,
      input.spreadHomeOdds ?? null,
      mktAhHome
    );
    const aCand = evaluateAhSide(
      "AWAY",
      -baseLine,
      input.spreadAwayOdds ?? null,
      mktAhAway
    );
    bestAh = hCand.stepScore >= aCand.stepScore ? hCand : aCand;
  }

  let verdictHandicap: SimpleVerdictHandicap =
    hasMarketLine && hasSpreadOdds
      ? { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" }
      : { status: "SKIP", labelTh: "รอราคาตลาด", labelEn: "Awaiting Odds" };
  if (
    bestAh &&
    (bestAh.effectiveWinProb >= 0.54 ||
      (bestAh.nonLossProb >= 0.64 && bestAh.effectiveWinProb >= 0.52))
  ) {
    const teamShort = bestAh.side === "HOME" ? input.homeShort : input.awayShort;
    const lineTxt = formatLine(bestAh.line);
    verdictHandicap = {
      status: "PICK",
      side: bestAh.side,
      line: bestAh.line,
      labelTh: `${teamShort} ${lineTxt}`,
      labelEn: `${teamShort} ${lineTxt}`,
    };
  }

  // Over/Under 2.5 Verdict (strictly requires real O/U 2.5 market odds)
  const hasOuOdds =
    typeof input.over25Odds === "number" &&
    input.over25Odds > 1.01 &&
    typeof input.under25Odds === "number" &&
    input.under25Odds > 1.01;
  let overUnderQuant: OverUnderQuantSummary | null = null;
  let verdictOverUnder: SimpleVerdictOverUnder = hasOuOdds
    ? { status: "SKIP", labelTh: "ไม่น่าเล่น", labelEn: "Skip" }
    : { status: "SKIP", labelTh: "รอราคาตลาด", labelEn: "Awaiting Odds" };

  if (hasOuOdds && input.over25Odds && input.under25Odds) {
    const pOver = Math.min(1, Math.max(0, over25Prob));
    const pUnder = 1.0 - pOver;
    const io = 1.0 / input.over25Odds;
    const iu = 1.0 / input.under25Odds;
    const mktOver = io / (io + iu);
    const mktUnder = iu / (io + iu);
    const evOver = round2((pOver * input.over25Odds - 1.0) * 100);
    const evUnder = round2((pUnder * input.under25Odds - 1.0) * 100);
    const pickOver = evOver >= evUnder;
    overUnderQuant = {
      line: 2.5,
      side: pickOver ? "OVER_2_5" : "UNDER_2_5",
      odds: round2(pickOver ? input.over25Odds : input.under25Odds),
      modelProb: round6(pickOver ? pOver : pUnder),
      marketProb: round6(pickOver ? mktOver : mktUnder),
      evPct: pickOver ? evOver : evUnder,
    };
    const isOuQualified =
      (overUnderQuant.modelProb >= 0.60 && (overUnderQuant.evPct ?? -100) >= 0) ||
      ((overUnderQuant.evPct ?? -100) >= 3.0 && overUnderQuant.modelProb >= 0.52);
    if (isOuQualified) {
      verdictOverUnder = {
        status: "PICK",
        side: overUnderQuant.side,
        labelTh: overUnderQuant.side === "OVER_2_5" ? "สูง 2.5" : "ต่ำ 2.5",
        labelEn: overUnderQuant.side === "OVER_2_5" ? "Over 2.5" : "Under 2.5",
      };
    }
  }

  const marketStatus: MarketStatus =
    hasOdds && hasSpreadOdds && hasOuOdds
      ? "FULL_MARKET"
      : hasOdds || hasSpreadOdds || hasOuOdds
        ? "PARTIAL_MARKET"
        : "AWAITING_ODDS";

  const decisionReasons: DecisionReason[] = [];
  if (!hasSpreadOdds) {
    decisionReasons.push({
      code: "NO_HDP_ODDS",
      labelTh: "ยังไม่มีราคาต่อรองจริงจากตลาด (งดออกทรรศนะ HDP และงดจัดสเต็ป)",
      labelEn: "No live Handicap market odds (HDP & Step skipped)",
      tone: "WARNING",
    });
  }
  if (hasElo && hElo !== null && aElo !== null && Math.abs(hElo - aElo) >= 75) {
    const fav = hElo > aElo ? input.homeShort : input.awayShort;
    const diff = Math.round(Math.abs(hElo - aElo));
    decisionReasons.push({
      code: "ELO_GAP",
      labelTh: `ค่าพลัง Elo ของ ${fav} เหนือกว่า +${diff} แต้ม`,
      labelEn: `${fav} holds +${diff} Elo advantage`,
      tone: "POSITIVE",
    });
  }
  if (valueEdge?.isPositiveEv && valueEdge.evPct !== null && valueEdge.modelProb !== null && valueEdge.marketProb !== null) {
    decisionReasons.push({
      code: "POSITIVE_EV",
      labelTh: `ราคาตลาดจ่ายคุ้มค่า +EV ${valueEdge.evPct.toFixed(1)}% (โมเดล ${(valueEdge.modelProb * 100).toFixed(1)}% vs ตลาด ${(valueEdge.marketProb * 100).toFixed(1)}%)`,
      labelEn: `+EV ${valueEdge.evPct.toFixed(1)}% edge (Model ${(valueEdge.modelProb * 100).toFixed(1)}% vs Market ${(valueEdge.marketProb * 100).toFixed(1)}%)`,
      tone: "POSITIVE",
    });
  }
  const totalLam = lamH + lamA;
  if (totalLam >= 2.85) {
    decisionReasons.push({
      code: "HIGH_XG",
      labelTh: `คาดการณ์ประตูรวมสูง (${totalLam.toFixed(2)} ประตู · โอกาสสูง 2.5 ${(over25Prob * 100).toFixed(0)}%)`,
      labelEn: `High expected goals (${totalLam.toFixed(2)} · Over 2.5 ${(over25Prob * 100).toFixed(0)}%)`,
      tone: "NEUTRAL",
    });
  } else if (totalLam <= 2.15) {
    decisionReasons.push({
      code: "LOW_XG",
      labelTh: `แนวโน้มเกมรัดกุม (${totalLam.toFixed(2)} ประตู · โอกาสต่ำ 2.5 ${((1 - over25Prob) * 100).toFixed(0)}%)`,
      labelEn: `Tight scoring profile (${totalLam.toFixed(2)} · Under 2.5 ${((1 - over25Prob) * 100).toFixed(0)}%)`,
      tone: "NEUTRAL",
    });
  }
  if (input.restDays && Math.abs(input.restDays.home - input.restDays.away) >= 2) {
    const fresher = input.restDays.home > input.restDays.away ? input.homeShort : input.awayShort;
    decisionReasons.push({
      code: "REST_ADVANTAGE",
      labelTh: `${fresher} ได้พักมากกว่า (${input.restDays.home} vs ${input.restDays.away} วัน)`,
      labelEn: `${fresher} has rest advantage (${input.restDays.home} vs ${input.restDays.away} days)`,
      tone: "POSITIVE",
    });
  }
  if (typeof input.steamHomeHdpPct === "number" && Math.abs(input.steamHomeHdpPct) >= 2.0) {
    decisionReasons.push({
      code: "MARKET_STEAM",
      labelTh: `ราคาต่อรองไหล ${input.steamHomeHdpPct > 0 ? "+" : ""}${input.steamHomeHdpPct.toFixed(1)}% เทียบราคาเปิด`,
      labelEn: `Handicap steam ${input.steamHomeHdpPct > 0 ? "+" : ""}${input.steamHomeHdpPct.toFixed(1)}pp vs open`,
      tone: "NEUTRAL",
    });
  }

  // Quarter-Kelly Stake Suggestion (strictly from real decimal odds)
  const kellyCandidates: KellySuggestion[] = [];
  const pushKelly = (
    market: "HDP" | "1X2" | "OU",
    pickLabelTh: string,
    pickLabelEn: string,
    decimalOdds: number | null | undefined,
    modelProb: number,
    evPct: number | null
  ) => {
    if (typeof decimalOdds !== "number" || decimalOdds <= 1.01) return;
    const ev = evPct ?? round2((modelProb * decimalOdds - 1.0) * 100);
    const rawKelly = Math.max(0, (ev / 100) / (decimalOdds - 1.0));
    const quarterKellyPct = Math.min(5.0, round2(rawKelly * 0.25 * 100));
    const suggestedUnits =
      quarterKellyPct > 0 ? Math.max(0.5, Math.min(5.0, round2(quarterKellyPct))) : 0.5;
    kellyCandidates.push({
      market,
      pickLabelTh,
      pickLabelEn,
      decimalOdds: round2(decimalOdds),
      modelProb: round6(modelProb),
      evPct: ev,
      quarterKellyPct,
      suggestedUnits,
    });
  };

  if (verdictHandicap.status === "PICK" && bestAh && bestAh.odds) {
    pushKelly(
      "HDP",
      verdictHandicap.labelTh,
      verdictHandicap.labelEn,
      bestAh.odds,
      bestAh.effectiveWinProb,
      bestAh.evPct
    );
  }
  if (verdict1x2.status === "PICK" && hasOdds) {
    const odds1x2 =
      verdict1x2.side === "HOME"
        ? input.homeOdds
        : verdict1x2.side === "AWAY"
          ? input.awayOdds
          : verdict1x2.side === "DRAW"
            ? input.drawOdds
            : null;
    const prob1x2 =
      verdict1x2.side === "HOME" ? pH : verdict1x2.side === "AWAY" ? pA : pD;
    pushKelly("1X2", verdict1x2.labelTh, verdict1x2.labelEn, odds1x2, prob1x2, null);
  } else if (valueEdge?.isPositiveEv && valueEdge.bestSide && valueEdge.decimalOdds && valueEdge.modelProb) {
    const sideLabelTh =
      valueEdge.bestSide === "HOME"
        ? `1 ${input.homeShort}`
        : valueEdge.bestSide === "AWAY"
          ? `2 ${input.awayShort}`
          : "X เสมอ";
    const sideLabelEn =
      valueEdge.bestSide === "HOME"
        ? `1 ${input.homeShort}`
        : valueEdge.bestSide === "AWAY"
          ? `2 ${input.awayShort}`
          : "X Draw";
    pushKelly("1X2", sideLabelTh, sideLabelEn, valueEdge.decimalOdds, valueEdge.modelProb, valueEdge.evPct);
  }
  if (verdictOverUnder.status === "PICK" && overUnderQuant && overUnderQuant.odds) {
    pushKelly(
      "OU",
      verdictOverUnder.labelTh,
      verdictOverUnder.labelEn,
      overUnderQuant.odds,
      overUnderQuant.modelProb,
      overUnderQuant.evPct
    );
  }

  kellyCandidates.sort((a, b) => b.evPct - a.evPct || b.modelProb - a.modelProb);
  const kellySuggestion = kellyCandidates[0] ?? null;

  const isHighHit =
    (verdict1x2.side === "HOME" && pH >= 0.7) ||
    (verdict1x2.side === "AWAY" && pA >= 0.7) ||
    (verdict1x2.side === "1X" && pH + pD >= 0.78) ||
    (verdict1x2.side === "X2" && pA + pD >= 0.78);
  const isValueEv = valueEdge?.isPositiveEv === true;
  const pickTag: PickTag =
    isHighHit && isValueEv ? "BOTH" : isHighHit ? "HIGH_HIT" : isValueEv ? "VALUE_EV" : null;

  return {
    verdict1x2,
    verdictHandicap,
    verdictOverUnder,
    isRecommended:
      verdict1x2.status === "PICK" ||
      verdictHandicap.status === "PICK" ||
      verdictOverUnder.status === "PICK",
    pickTag,
    marketStatus,
    decisionReasons,
    kellySuggestion,
    quant: {
      dataSource,
      calibrated,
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
      valueEdge,
      handicapQuant: bestAh,
      overUnderQuant,
    },
  };
}
