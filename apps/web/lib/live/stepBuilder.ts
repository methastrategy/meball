import type { LiveMatchItem } from "./schedule";
import type { HandicapQuantSummary } from "./verdict";

export interface StepLeg {
  matchId: string;
  dateBkk: string;
  kickoffTimeBkk: string;
  kickoffUtc: string;
  leagueCode: string;
  leagueNameTh: string;
  leagueNameEn: string;
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  side: "HOME" | "AWAY";
  line: number;
  pickLabel: string;
  odds: number;
  isEstimatedOdds: boolean;
  isMarketLine: boolean;
  pFullWinPct: number;
  pHalfWinPct: number;
  pPushPct: number;
  pHalfLossPct: number;
  pFullLossPct: number;
  nonLossProbPct: number;
  effectiveWinProbPct: number;
  evPct: number | null;
  stepScore: number;
}

export interface HandicapStepTicket {
  tier: 3 | 4 | 5;
  status: "READY" | "ABSTAIN";
  abstainReasonTh: string | null;
  abstainReasonEn: string | null;
  legs: StepLeg[];
  combinedMultiplier: number | null;
  jointSurvivalProbPct: number | null;
  jointFullWinProbPct: number | null;
}

export interface DailyHandicapStepsResponse {
  dateBkk: string;
  qualifiedCount: number;
  step3: HandicapStepTicket;
  step4: HandicapStepTicket;
  step5: HandicapStepTicket;
}

function formatLineLabel(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  if (Math.abs(rounded) < 1e-9) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function toStepLeg(m: LiveMatchItem, hq: HandicapQuantSummary): StepLeg {
  const teamShort = hq.side === "HOME" ? m.homeShort : m.awayShort;
  const pickLabel = `${teamShort} ${formatLineLabel(hq.line)}`;
  const hasRealOdds = typeof hq.odds === "number" && hq.odds > 1.01;
  const odds = hasRealOdds ? (hq.odds as number) : 1.9;

  return {
    matchId: m.id,
    dateBkk: m.dateBkk,
    kickoffTimeBkk: m.kickoffTimeBkk,
    kickoffUtc: m.kickoffUtc,
    leagueCode: m.leagueCode,
    leagueNameTh: m.leagueNameTh,
    leagueNameEn: m.leagueNameEn,
    homeName: m.homeName,
    homeShort: m.homeShort,
    awayName: m.awayName,
    awayShort: m.awayShort,
    side: hq.side,
    line: hq.line,
    pickLabel,
    odds: Number(odds.toFixed(2)),
    isEstimatedOdds: !hasRealOdds,
    isMarketLine: hq.isMarketLine,
    pFullWinPct: Number((hq.pFullWin * 100).toFixed(1)),
    pHalfWinPct: Number((hq.pHalfWin * 100).toFixed(1)),
    pPushPct: Number((hq.pPush * 100).toFixed(1)),
    pHalfLossPct: Number((hq.pHalfLoss * 100).toFixed(1)),
    pFullLossPct: Number((hq.pFullLoss * 100).toFixed(1)),
    nonLossProbPct: Number((hq.nonLossProb * 100).toFixed(1)),
    effectiveWinProbPct: Number((hq.effectiveWinProb * 100).toFixed(1)),
    evPct: hq.evPct,
    stepScore: hq.stepScore,
  };
}

function buildTicket(tier: 3 | 4 | 5, rankedLegs: StepLeg[]): HandicapStepTicket {
  if (rankedLegs.length < tier) {
    return {
      tier,
      status: "ABSTAIN",
      abstainReasonTh: `คู่แฮนดิแคปที่ผ่านเกณฑ์ยังไม่ครบ ${tier} คู่ (มี ${rankedLegs.length}/${tier} คู่) ระบบงดจัดสเต็ปอัตโนมัติ`,
      abstainReasonEn: `Only ${rankedLegs.length}/${tier} qualified Handicap matches available. Abstained to avoid forced filler legs.`,
      legs: [],
      combinedMultiplier: null,
      jointSurvivalProbPct: null,
      jointFullWinProbPct: null,
    };
  }

  const legs = rankedLegs.slice(0, tier);
  let mult = 1.0;
  let survival = 1.0;
  let fullWin = 1.0;

  for (const leg of legs) {
    mult *= leg.odds;
    survival *= leg.nonLossProbPct / 100.0;
    fullWin *= leg.pFullWinPct / 100.0;
  }

  return {
    tier,
    status: "READY",
    abstainReasonTh: null,
    abstainReasonEn: null,
    legs,
    combinedMultiplier: Number(mult.toFixed(2)),
    jointSurvivalProbPct: Number((survival * 100).toFixed(1)),
    jointFullWinProbPct: Number((fullWin * 100).toFixed(1)),
  };
}

export function buildDailyHandicapSteps(
  matches: LiveMatchItem[],
  dateBkk: string
): DailyHandicapStepsResponse {
  const seenIds = new Set<string>();
  const qualified: StepLeg[] = [];

  for (const m of matches) {
    if (seenIds.has(m.id)) continue;
    if (m.status !== "UPCOMING") continue;
    if (m.verdict.quant.dataSource === "ABSTAIN") continue;

    const hq = m.verdict.quant.handicapQuant;
    if (!hq) continue;
    if (hq.nonLossProb < 0.58 || hq.effectiveWinProb < 0.48) continue;

    seenIds.add(m.id);
    qualified.push(toStepLeg(m, hq));
  }

  const safeRanked = [...qualified].sort(
    (a, b) =>
      b.nonLossProbPct - a.nonLossProbPct ||
      b.stepScore - a.stepScore ||
      a.kickoffUtc.localeCompare(b.kickoffUtc)
  );
  const balancedRanked = [...qualified].sort(
    (a, b) =>
      b.stepScore - a.stepScore ||
      b.nonLossProbPct - a.nonLossProbPct ||
      a.kickoffUtc.localeCompare(b.kickoffUtc)
  );
  const valueRanked = [...qualified].sort((a, b) => {
    const evA = Math.max(-5, Math.min(15, a.evPct ?? 0));
    const evB = Math.max(-5, Math.min(15, b.evPct ?? 0));
    const scoreA = 0.7 * a.stepScore + 0.3 * ((evA + 5) / 20);
    const scoreB = 0.7 * b.stepScore + 0.3 * ((evB + 5) / 20);
    return scoreB - scoreA || a.kickoffUtc.localeCompare(b.kickoffUtc);
  });

  return {
    dateBkk,
    qualifiedCount: qualified.length,
    step3: buildTicket(3, safeRanked),
    step4: buildTicket(4, balancedRanked),
    step5: buildTicket(5, valueRanked),
  };
}
