import type { LiveMatchItem } from "./schedule";
import type { HandicapQuantSummary, OverUnderQuantSummary } from "./verdict";

export type StepMarket = "HDP" | "1X2" | "OU";
export type StepSide = "HOME" | "AWAY" | "DRAW" | "1X" | "X2" | "OVER_2_5" | "UNDER_2_5";

export interface StepLeg {
  matchId: string;
  dateBkk: string;
  kickoffTimeBkk: string;
  isNextDayKickoff?: boolean;
  kickoffUtc: string;
  leagueCode: string;
  leagueNameTh: string;
  leagueNameEn: string;
  homeName: string;
  homeShort: string;
  awayName: string;
  awayShort: string;
  market?: StepMarket;
  side: StepSide;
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
  tier: 2 | 3 | 4 | 5;
  mode?: "HANDICAP" | "MIXED";
  status: "READY" | "ABSTAIN";
  abstainReasonTh: string | null;
  abstainReasonEn: string | null;
  legs: StepLeg[];
  combinedMultiplier: number | null;
  jointSurvivalProbPct: number | null;
  jointFullWinProbPct: number | null;
}

export interface StepTicketSuite {
  qualifiedCount: number;
  step2: HandicapStepTicket;
  step3: HandicapStepTicket;
  step4: HandicapStepTicket;
  step5: HandicapStepTicket;
}

export interface DailyHandicapStepsResponse {
  dateBkk: string;
  qualifiedCount: number;
  step2: HandicapStepTicket;
  step3: HandicapStepTicket;
  step4: HandicapStepTicket;
  step5: HandicapStepTicket;
  mixedSteps: StepTicketSuite;
}

function formatLineLabel(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  if (Math.abs(rounded) < 1e-9) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function toHdpStepLeg(m: LiveMatchItem, hq: HandicapQuantSummary): StepLeg | null {
  if (!hq.isMarketLine || typeof hq.odds !== "number" || hq.odds <= 1.01) {
    return null;
  }
  const teamShort = hq.side === "HOME" ? m.homeShort : m.awayShort;
  const pickLabel = `${teamShort} ${formatLineLabel(hq.line)}`;

  return {
    matchId: m.id,
    dateBkk: m.dateBkk,
    kickoffTimeBkk: m.kickoffTimeBkk,
    isNextDayKickoff: m.isNextDayKickoff,
    kickoffUtc: m.kickoffUtc,
    leagueCode: m.leagueCode,
    leagueNameTh: m.leagueNameTh,
    leagueNameEn: m.leagueNameEn,
    homeName: m.homeName,
    homeShort: m.homeShort,
    awayName: m.awayName,
    awayShort: m.awayShort,
    market: "HDP",
    side: hq.side,
    line: hq.line,
    pickLabel,
    odds: Number(hq.odds.toFixed(2)),
    isEstimatedOdds: false,
    isMarketLine: true,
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

function to1x2StepLeg(m: LiveMatchItem): StepLeg | null {
  const probs = m.verdict.quant.probs1x2;
  const mo = m.marketOdds;
  if (!probs || !mo) return null;

  const candidates: Array<{ side: "HOME" | "AWAY" | "DRAW"; prob: number; odds: number; label: string }> = [];
  if (typeof mo.homeOdds === "number" && mo.homeOdds > 1.01 && probs.home >= 0.60) {
    candidates.push({ side: "HOME", prob: probs.home, odds: mo.homeOdds, label: `1 ${m.homeShort}` });
  }
  if (typeof mo.awayOdds === "number" && mo.awayOdds > 1.01 && probs.away >= 0.60) {
    candidates.push({ side: "AWAY", prob: probs.away, odds: mo.awayOdds, label: `2 ${m.awayShort}` });
  }
  if (typeof mo.drawOdds === "number" && mo.drawOdds > 1.01 && probs.draw >= 0.36 && probs.draw * mo.drawOdds - 1 >= 0.03) {
    candidates.push({ side: "DRAW", prob: probs.draw, odds: mo.drawOdds, label: "X Draw" });
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.prob - a.prob);
  const best = candidates[0];
  const evRaw = best.prob * best.odds - 1.0;
  const evClamped = Math.max(-0.05, Math.min(0.15, evRaw));
  const stepScore = 0.8 * best.prob + 0.2 * ((evClamped + 0.05) / 0.2);
  const pct = Number((best.prob * 100).toFixed(1));

  return {
    matchId: m.id,
    dateBkk: m.dateBkk,
    kickoffTimeBkk: m.kickoffTimeBkk,
    isNextDayKickoff: m.isNextDayKickoff,
    kickoffUtc: m.kickoffUtc,
    leagueCode: m.leagueCode,
    leagueNameTh: m.leagueNameTh,
    leagueNameEn: m.leagueNameEn,
    homeName: m.homeName,
    homeShort: m.homeShort,
    awayName: m.awayName,
    awayShort: m.awayShort,
    market: "1X2",
    side: best.side,
    line: 0,
    pickLabel: best.label,
    odds: Number(best.odds.toFixed(2)),
    isEstimatedOdds: false,
    isMarketLine: true,
    pFullWinPct: pct,
    pHalfWinPct: 0,
    pPushPct: 0,
    pHalfLossPct: 0,
    pFullLossPct: Number(((1 - best.prob) * 100).toFixed(1)),
    nonLossProbPct: pct,
    effectiveWinProbPct: pct,
    evPct: Number((evRaw * 100).toFixed(2)),
    stepScore: Number(stepScore.toFixed(6)),
  };
}

function toOuStepLeg(m: LiveMatchItem, ouq: OverUnderQuantSummary): StepLeg | null {
  if (typeof ouq.odds !== "number" || ouq.odds <= 1.01) return null;
  if (ouq.modelProb < 0.58) return null;
  const evRaw = ouq.modelProb * ouq.odds - 1.0;
  const evClamped = Math.max(-0.05, Math.min(0.15, evRaw));
  const stepScore = 0.8 * ouq.modelProb + 0.2 * ((evClamped + 0.05) / 0.2);
  const pct = Number((ouq.modelProb * 100).toFixed(1));

  return {
    matchId: m.id,
    dateBkk: m.dateBkk,
    kickoffTimeBkk: m.kickoffTimeBkk,
    isNextDayKickoff: m.isNextDayKickoff,
    kickoffUtc: m.kickoffUtc,
    leagueCode: m.leagueCode,
    leagueNameTh: m.leagueNameTh,
    leagueNameEn: m.leagueNameEn,
    homeName: m.homeName,
    homeShort: m.homeShort,
    awayName: m.awayName,
    awayShort: m.awayShort,
    market: "OU",
    side: ouq.side,
    line: 2.5,
    pickLabel: ouq.side === "OVER_2_5" ? "Over 2.5" : "Under 2.5",
    odds: Number(ouq.odds.toFixed(2)),
    isEstimatedOdds: false,
    isMarketLine: true,
    pFullWinPct: pct,
    pHalfWinPct: 0,
    pPushPct: 0,
    pHalfLossPct: 0,
    pFullLossPct: Number(((1 - ouq.modelProb) * 100).toFixed(1)),
    nonLossProbPct: pct,
    effectiveWinProbPct: pct,
    evPct: ouq.evPct,
    stepScore: Number(stepScore.toFixed(6)),
  };
}

function buildTicket(
  tier: 2 | 3 | 4 | 5,
  rankedLegs: StepLeg[],
  mode: "HANDICAP" | "MIXED"
): HandicapStepTicket {
  if (rankedLegs.length < tier) {
    return {
      tier,
      mode,
      status: "ABSTAIN",
      abstainReasonTh:
        mode === "MIXED"
          ? `คู่ตลาดผสมที่มีราคาตลาดจริงยังไม่ครบ ${tier} คู่ (มี ${rankedLegs.length}/${tier} คู่) ระบบงดจัดสเต็ปอัตโนมัติ`
          : `คู่แฮนดิแคปที่มีราคาตลาดจริงยังไม่ครบ ${tier} คู่ (มี ${rankedLegs.length}/${tier} คู่) ระบบงดจัดสเต็ปอัตโนมัติ`,
      abstainReasonEn: `Only ${rankedLegs.length}/${tier} qualified real-odds matches available. Abstained to avoid filler legs or estimated lines.`,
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
    mode,
    status: "READY",
    abstainReasonTh: null,
    abstainReasonEn: null,
    legs,
    combinedMultiplier: Number(mult.toFixed(2)),
    jointSurvivalProbPct: Number((survival * 100).toFixed(1)),
    jointFullWinProbPct: Number((fullWin * 100).toFixed(1)),
  };
}

function buildTicketSuite(qualified: StepLeg[], mode: "HANDICAP" | "MIXED"): StepTicketSuite {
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
    qualifiedCount: qualified.length,
    step2: buildTicket(2, safeRanked, mode),
    step3: buildTicket(3, safeRanked, mode),
    step4: buildTicket(4, balancedRanked, mode),
    step5: buildTicket(5, valueRanked, mode),
  };
}

export function buildDailyHandicapSteps(
  matches: LiveMatchItem[],
  dateBkk: string
): DailyHandicapStepsResponse {
  const seenHdpIds = new Set<string>();
  const hdpQualified: StepLeg[] = [];
  const seenMixedIds = new Set<string>();
  const mixedQualified: StepLeg[] = [];

  for (const m of matches) {
    if (m.status !== "UPCOMING") continue;
    if (m.verdict.quant.dataSource === "ABSTAIN") continue;

    const hq = m.verdict.quant.handicapQuant;
    let hdpLeg: StepLeg | null = null;
    if (hq && hq.nonLossProb >= 0.58 && hq.effectiveWinProb >= 0.48) {
      hdpLeg = toHdpStepLeg(m, hq);
      if (hdpLeg && !seenHdpIds.has(m.id)) {
        seenHdpIds.add(m.id);
        hdpQualified.push(hdpLeg);
      }
    }

    if (!seenMixedIds.has(m.id)) {
      const candidates: StepLeg[] = [];
      if (hdpLeg) candidates.push(hdpLeg);
      const leg1x2 = to1x2StepLeg(m);
      if (leg1x2) candidates.push(leg1x2);
      const ouq = m.verdict.quant.overUnderQuant;
      if (ouq) {
        const legOu = toOuStepLeg(m, ouq);
        if (legOu) candidates.push(legOu);
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.stepScore - a.stepScore);
        seenMixedIds.add(m.id);
        mixedQualified.push(candidates[0]);
      }
    }
  }

  const hdpSuite = buildTicketSuite(hdpQualified, "HANDICAP");
  const mixedSuite = buildTicketSuite(mixedQualified, "MIXED");

  return {
    dateBkk,
    qualifiedCount: hdpSuite.qualifiedCount,
    step2: hdpSuite.step2,
    step3: hdpSuite.step3,
    step4: hdpSuite.step4,
    step5: hdpSuite.step5,
    mixedSteps: mixedSuite,
  };
}
