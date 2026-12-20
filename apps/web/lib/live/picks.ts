import {
  captureUpcomingPicksAsync,
  getLedgerEntriesMapAsync,
  reconcileLedgerWithScheduleAsync,
  type PaperLedgerEntry,
} from "./ledger";
import { getBangkokDateString, getLiveScheduleForDate, type LiveMatchItem } from "./schedule";
import { buildDailyHandicapSteps, type DailyHandicapStepsResponse } from "./stepBuilder";
import {
  captureDailyStepsAsync,
  getStepLedgerSummaryAsync,
  reconcileStepTicketsWithScheduleAsync,
  type StepLedgerSummary,
} from "./stepLedger";

export type Grade1x2 = "WIN" | "LOSS" | "PENDING" | null;
export type GradeHdp = "FULL_WIN" | "HALF_WIN" | "PUSH" | "HALF_LOSS" | "FULL_LOSS" | "PENDING" | null;

export interface GradedPickItem extends LiveMatchItem {
  bucket: "UPCOMING_OR_TODAY" | "PAST_SETTLED";
  grade1x2: Grade1x2;
  gradeHandicap: GradeHdp;
  provenance: "LEDGER_FROZEN" | "SETTLED_CACHE";
  capturedAt?: string | null;
}

export interface PicksSummaryResponse {
  updatedAt: string;
  todayDate: string;
  rangeDates: string[];
  counts: {
    totalPicks: number;
    upcomingAndToday: number;
    pastSettled: number;
    ledgerFrozen: number;
  };
  stats1x2: {
    settled: number;
    wins: number;
    losses: number;
    winRatePct: number | null;
  };
  statsHandicap: {
    settled: number;
    fullWins: number;
    halfWins: number;
    pushes: number;
    halfLosses: number;
    fullLosses: number;
    winRatePct: number | null;
  };
  dailySteps: DailyHandicapStepsResponse;
  stepHistory: StepLedgerSummary;
  stepMatches: Record<string, LiveMatchItem>;
  picks: GradedPickItem[];
}

export function grade1x2Outcome(m: LiveMatchItem): Grade1x2 {
  const v = m.verdict.verdict1x2;
  if (v.status !== "PICK" || !v.side) return null;
  if (m.status !== "FINISHED" || m.homeScore === null || m.awayScore === null) {
    return "PENDING";
  }
  const hg = m.homeScore;
  const ag = m.awayScore;
  if (v.side === "HOME") return hg > ag ? "WIN" : "LOSS";
  if (v.side === "AWAY") return ag > hg ? "WIN" : "LOSS";
  if (v.side === "DRAW") return hg === ag ? "WIN" : "LOSS";
  if (v.side === "1X") return hg >= ag ? "WIN" : "LOSS";
  if (v.side === "X2") return ag >= hg ? "WIN" : "LOSS";
  return null;
}

export function gradeHandicapOutcome(m: LiveMatchItem): GradeHdp {
  const v = m.verdict.verdictHandicap;
  if (v.status !== "PICK" || !v.side || v.line === undefined) return null;
  if (m.status !== "FINISHED" || m.homeScore === null || m.awayScore === null) {
    return "PENDING";
  }
  const hg = m.homeScore;
  const ag = m.awayScore;
  const diff = (v.side === "HOME" ? hg - ag : ag - hg) + v.line;
  if (diff > 0.25 + 1e-9) return "FULL_WIN";
  if (Math.abs(diff - 0.25) <= 1e-9) return "HALF_WIN";
  if (Math.abs(diff) <= 1e-9) return "PUSH";
  if (Math.abs(diff + 0.25) <= 1e-9) return "HALF_LOSS";
  return "FULL_LOSS";
}

function formatLeagueMeta(leagueCode: string): { en: string; th: string } {
  const map: Record<string, { en: string; th: string }> = {
    EPL: { en: "Premier League", th: "พรีเมียร์ลีก" },
    E1: { en: "EFL Championship", th: "แชมเปียนชิพ อังกฤษ" },
    FA_CUP: { en: "FA Cup", th: "เอฟเอ คัพ" },
    EFL_CUP: { en: "EFL Cup", th: "คาราบาว คัพ" },
    LA_LIGA: { en: "La Liga", th: "ลาลีกา" },
    COPA_DEL_REY: { en: "Copa del Rey", th: "โกปา เดล เรย์" },
    BUNDESLIGA: { en: "Bundesliga", th: "บุนเดสลีกา" },
    SERIE_A: { en: "Serie A", th: "เซเรีย อา" },
    LIGUE_1: { en: "Ligue 1", th: "ลีกเอิง" },
    N1: { en: "Eredivisie", th: "เอเรดิวิซี ฮอลแลนด์" },
    P1: { en: "Primeira Liga", th: "ปรีไมรา ลีกา โปรตุเกส" },
    THAI_L1: { en: "Thai League 1", th: "ไทยลีก 1" },
    J1: { en: "J1 League", th: "เจลีก 1" },
    K1: { en: "K League 1", th: "เคลีก 1" },
    MLS: { en: "MLS", th: "เมเจอร์ลีก ซอคเกอร์" },
    UCL: { en: "Champions League", th: "แชมเปียนส์ลีก" },
    UEL: { en: "Europa League", th: "ยูโรปาลีก" },
    UECL: { en: "Conference League", th: "ยูโรปา คอนเฟอเรนซ์ ลีก" },
  };
  return map[leagueCode] ?? { en: leagueCode, th: leagueCode };
}

function formatBkkTimeFromIso(isoStr: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Bangkok",
    }).format(new Date(isoStr));
  } catch {
    return "--:--";
  }
}

function buildFrozenMatchFromLedger(base: LiveMatchItem, entry: PaperLedgerEntry): LiveMatchItem {
  const hasHighHit =
    entry.verdict1x2.status === "PICK" || entry.verdictHandicap.status === "PICK";
  const hasValueEv = entry.valueEdge?.isPositiveEv === true;
  const pickTag =
    hasHighHit && hasValueEv ? "BOTH" : hasHighHit ? "HIGH_HIT" : hasValueEv ? "VALUE_EV" : null;
  return {
    ...base,
    steamHdpPct: entry.steamHdpPct,
    steam1x2Pct: entry.steam1x2Pct,
    verdict: {
      ...base.verdict,
      verdict1x2: entry.verdict1x2,
      verdictHandicap: entry.verdictHandicap,
      isRecommended: true,
      pickTag,
      quant: {
        ...base.verdict.quant,
        dataSource: entry.dataSource,
        probs1x2: entry.probs1x2,
        marketDevig1x2: entry.marketDevig1x2,
        valueEdge: entry.valueEdge,
      },
    },
  };
}

function synthesizeSettledPickFromLedger(entry: PaperLedgerEntry): GradedPickItem {
  const lg = formatLeagueMeta(entry.leagueCode);
  const hasHighHit =
    entry.verdict1x2.status === "PICK" || entry.verdictHandicap.status === "PICK";
  const hasValueEv = entry.valueEdge?.isPositiveEv === true;
  const pickTag =
    hasHighHit && hasValueEv ? "BOTH" : hasHighHit ? "HIGH_HIT" : hasValueEv ? "VALUE_EV" : null;
  return {
    id: entry.matchId,
    leagueCode: entry.leagueCode,
    leagueNameEn: lg.en,
    leagueNameTh: lg.th,
    homeName: entry.homeName,
    homeShort: entry.homeName.slice(0, 3).toUpperCase(),
    homeLogo: null,
    awayName: entry.awayName,
    awayShort: entry.awayName.slice(0, 3).toUpperCase(),
    awayLogo: null,
    kickoffUtc: entry.kickoffUtc,
    kickoffTimeBkk: formatBkkTimeFromIso(entry.kickoffUtc),
    dateBkk: entry.dateBkk,
    status: "FINISHED",
    minuteDisplay: "FT",
    homeScore: entry.finalHomeScore,
    awayScore: entry.finalAwayScore,
    venue: null,
    steamHdpPct: entry.steamHdpPct,
    steam1x2Pct: entry.steam1x2Pct,
    verdict: {
      verdict1x2: entry.verdict1x2,
      verdictHandicap: entry.verdictHandicap,
      isRecommended: true,
      pickTag,
      quant: {
        dataSource: entry.dataSource,
        calibrated: false,
        homeElo: null,
        awayElo: null,
        lambdaHome: null,
        lambdaAway: null,
        probs1x2: entry.probs1x2,
        marketDevig1x2: entry.marketDevig1x2,
        over25Prob: null,
        bttsProb: null,
        fairAhiLine: null,
        scoreMatrix6x6: null,
        valueEdge: entry.valueEdge,
      },
    },
    bucket: "PAST_SETTLED",
    grade1x2: entry.grade1x2,
    gradeHandicap: entry.gradeHandicap,
    provenance: "LEDGER_FROZEN",
    capturedAt: entry.capturedAt,
  };
}

export async function getPicksSummary(): Promise<PicksSummaryResponse> {
  const offsets = [-4, -3, -2, -1, 0, 1, 2];
  const todayDate = getBangkokDateString(0);
  const rangeDates = offsets.map((off) => getBangkokDateString(off));

  const settled = await Promise.allSettled(
    rangeDates.map((d) => getLiveScheduleForDate(d))
  );

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    try {
      await captureUpcomingPicksAsync(res.value);
      await reconcileLedgerWithScheduleAsync(res.value);
    } catch {
      // Never block /picks rendering if ledger disk/DB write is unavailable
    }
  }

  const ledgerMap = await getLedgerEntriesMapAsync();
  const seen = new Set<string>();
  const picks: GradedPickItem[] = [];

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const m of res.value.matches) {
      const ledgerEntry = ledgerMap.get(m.id);
      if (!ledgerEntry && !m.verdict.isRecommended && m.verdict.quant.valueEdge?.isPositiveEv !== true) {
        continue;
      }
      if (seen.has(m.id)) continue;
      seen.add(m.id);

      if (ledgerEntry) {
        const frozenMatch = buildFrozenMatchFromLedger(m, ledgerEntry);
        const g1x2 =
          ledgerEntry.status === "SETTLED"
            ? ledgerEntry.grade1x2
            : grade1x2Outcome(frozenMatch);
        const ghdp =
          ledgerEntry.status === "SETTLED"
            ? ledgerEntry.gradeHandicap
            : gradeHandicapOutcome(frozenMatch);
        const isPast = frozenMatch.status === "FINISHED" || ledgerEntry.status === "SETTLED";

        picks.push({
          ...frozenMatch,
          bucket: isPast ? "PAST_SETTLED" : "UPCOMING_OR_TODAY",
          grade1x2: g1x2,
          gradeHandicap: ghdp,
          provenance: "LEDGER_FROZEN",
          capturedAt: ledgerEntry.capturedAt,
        });
      } else {
        const g1x2 = grade1x2Outcome(m);
        const ghdp = gradeHandicapOutcome(m);
        const isPast = m.status === "FINISHED";

        picks.push({
          ...m,
          bucket: isPast ? "PAST_SETTLED" : "UPCOMING_OR_TODAY",
          grade1x2: g1x2,
          gradeHandicap: ghdp,
          provenance: "SETTLED_CACHE",
          capturedAt: null,
        });
      }
    }
  }

  for (const entry of ledgerMap.values()) {
    if (entry.status !== "SETTLED" || seen.has(entry.matchId)) continue;
    seen.add(entry.matchId);
    picks.push(synthesizeSettledPickFromLedger(entry));
  }

  // Sort upcoming/today ascending by kickoff, past settled descending by kickoff
  picks.sort((a, b) => {
    if (a.bucket !== b.bucket) {
      return a.bucket === "UPCOMING_OR_TODAY" ? -1 : 1;
    }
    if (a.bucket === "UPCOMING_OR_TODAY") {
      return a.kickoffUtc.localeCompare(b.kickoffUtc);
    }
    return b.kickoffUtc.localeCompare(a.kickoffUtc);
  });

  let wins1x2 = 0;
  let losses1x2 = 0;
  let fw = 0;
  let hw = 0;
  let push = 0;
  let hl = 0;
  let fl = 0;

  for (const p of picks) {
    if (p.grade1x2 === "WIN") wins1x2 += 1;
    else if (p.grade1x2 === "LOSS") losses1x2 += 1;

    if (p.gradeHandicap === "FULL_WIN") fw += 1;
    else if (p.gradeHandicap === "HALF_WIN") hw += 1;
    else if (p.gradeHandicap === "PUSH") push += 1;
    else if (p.gradeHandicap === "HALF_LOSS") hl += 1;
    else if (p.gradeHandicap === "FULL_LOSS") fl += 1;
  }

  const settled1x2 = wins1x2 + losses1x2;
  const nonPushHdp = fw + hw + hl + fl;
  const settledHdp = nonPushHdp + push;

  // Build Daily Steps (2/3/4/5 + Mixed) strictly from todayDate's Thai-matchday (08:00-07:59 BKK) upcoming fixtures
  const upcomingPool: LiveMatchItem[] = [];
  const matchById = new Map<string, LiveMatchItem>();
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const m of res.value.matches) {
      if (!matchById.has(m.id)) matchById.set(m.id, m);
    }
    if (res.value.date !== todayDate) continue;
    for (const m of res.value.matches) {
      if (m.status === "UPCOMING") upcomingPool.push(m);
    }
  }
  const dailySteps = buildDailyHandicapSteps(upcomingPool, todayDate);

  const stepMatches: Record<string, LiveMatchItem> = {};
  const allTickets = [
    dailySteps.step2,
    dailySteps.step3,
    dailySteps.step4,
    dailySteps.step5,
    dailySteps.mixedSteps.step2,
    dailySteps.mixedSteps.step3,
    dailySteps.mixedSteps.step4,
    dailySteps.mixedSteps.step5,
  ];
  for (const t of allTickets) {
    for (const leg of t.legs) {
      const found = matchById.get(leg.matchId);
      if (found) stepMatches[leg.matchId] = found;
    }
  }

  try {
    await captureDailyStepsAsync(dailySteps);
    for (const res of settled) {
      if (res.status === "fulfilled") {
        await reconcileStepTicketsWithScheduleAsync(res.value);
      }
    }
  } catch {
    // Never block /picks rendering if step ledger disk/DB write is unavailable
  }
  const stepHistory = await getStepLedgerSummaryAsync();

  return {
    updatedAt: new Date().toISOString(),
    todayDate,
    rangeDates,
    counts: {
      totalPicks: picks.length,
      upcomingAndToday: picks.filter((p) => p.bucket === "UPCOMING_OR_TODAY").length,
      pastSettled: picks.filter((p) => p.bucket === "PAST_SETTLED").length,
      ledgerFrozen: picks.filter((p) => p.provenance === "LEDGER_FROZEN").length,
    },
    stats1x2: {
      settled: settled1x2,
      wins: wins1x2,
      losses: losses1x2,
      winRatePct: settled1x2 > 0 ? Number(((wins1x2 / settled1x2) * 100).toFixed(1)) : null,
    },
    statsHandicap: {
      settled: settledHdp,
      fullWins: fw,
      halfWins: hw,
      pushes: push,
      halfLosses: hl,
      fullLosses: fl,
      winRatePct: nonPushHdp > 0 ? Number((((fw + 0.5 * hw) / nonPushHdp) * 100).toFixed(1)) : null,
    },
    dailySteps,
    stepHistory,
    stepMatches,
    picks,
  };
}
