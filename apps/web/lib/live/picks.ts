import { getBangkokDateString, getLiveScheduleForDate, type LiveMatchItem } from "./schedule";

export type Grade1x2 = "WIN" | "LOSS" | "PENDING" | null;
export type GradeHdp = "FULL_WIN" | "HALF_WIN" | "PUSH" | "HALF_LOSS" | "FULL_LOSS" | "PENDING" | null;

export interface GradedPickItem extends LiveMatchItem {
  bucket: "UPCOMING_OR_TODAY" | "PAST_SETTLED";
  grade1x2: Grade1x2;
  gradeHandicap: GradeHdp;
  liveGrade1x2?: Grade1x2;
  liveGradeHandicap?: GradeHdp;
}

export interface PicksSummaryResponse {
  updatedAt: string;
  todayDate: string;
  rangeDates: string[];
  counts: {
    totalPicks: number;
    upcomingAndToday: number;
    pastSettled: number;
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
  picks: GradedPickItem[];
}

export function grade1x2Outcome(m: LiveMatchItem, includeLive = false): Grade1x2 {
  const v = m.verdict.verdict1x2;
  if (v.status !== "PICK" || !v.side) return null;
  if ((m.status !== "FINISHED" && !(includeLive && (m.status === "LIVE" || m.status === "HALFTIME"))) || m.homeScore === null || m.awayScore === null) {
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

export function gradeHandicapOutcome(m: LiveMatchItem, includeLive = false): GradeHdp {
  const v = m.verdict.verdictHandicap;
  if (v.status !== "PICK" || !v.side || v.line === undefined) return null;
  if ((m.status !== "FINISHED" && !(includeLive && (m.status === "LIVE" || m.status === "HALFTIME"))) || m.homeScore === null || m.awayScore === null) {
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

export async function getPicksSummary(): Promise<PicksSummaryResponse> {
  const offsets = [-4, -3, -2, -1, 0, 1, 2];
  const todayDate = getBangkokDateString(0);
  const rangeDates = offsets.map((off) => getBangkokDateString(off));

  const settled = await Promise.allSettled(
    rangeDates.map((d) => getLiveScheduleForDate(d))
  );

  const seen = new Set<string>();
  const picks: GradedPickItem[] = [];

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const m of res.value.matches) {
      if (!m.verdict.isRecommended) continue;
      if (seen.has(m.id)) continue;
      seen.add(m.id);

      const g1x2 = grade1x2Outcome(m);
      const ghdp = gradeHandicapOutcome(m);
      const isPast = m.status === "FINISHED";

      picks.push({
        ...m,
        bucket: isPast ? "PAST_SETTLED" : "UPCOMING_OR_TODAY",
        grade1x2: g1x2,
        gradeHandicap: ghdp,
        liveGrade1x2: m.status === "LIVE" || m.status === "HALFTIME" ? grade1x2Outcome(m, true) : null,
        liveGradeHandicap: m.status === "LIVE" || m.status === "HALFTIME" ? gradeHandicapOutcome(m, true) : null,
      });
    }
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

  return {
    updatedAt: new Date().toISOString(),
    todayDate,
    rangeDates,
    counts: {
      totalPicks: picks.length,
      upcomingAndToday: picks.filter((p) => p.bucket === "UPCOMING_OR_TODAY").length,
      pastSettled: picks.filter((p) => p.bucket === "PAST_SETTLED").length,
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
    picks,
  };
}
