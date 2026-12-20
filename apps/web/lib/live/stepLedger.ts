import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GradeHdp } from "./picks";
import type { LiveMatchItem, LiveScheduleResponse } from "./schedule";
import type { DailyHandicapStepsResponse, HandicapStepTicket, StepLeg } from "./stepBuilder";
import {
  fetchSupabaseStepTickets,
  isSupabaseConfigured,
  upsertSupabaseStepTickets,
  type StepLedgerRecord,
} from "./supabaseStore";

export interface StepLedgerLeg extends StepLeg {
  grade: GradeHdp;
  finalHomeScore: number | null;
  finalAwayScore: number | null;
  legMultiplier: number | null;
}

export interface StepLedgerTicket {
  stepKey: string;
  dateBkk: string;
  tier: 2 | 3 | 4 | 5;
  status: "READY" | "ABSTAIN";
  combinedMultiplier: number | null;
  jointSurvivalProbPct: number | null;
  legs: StepLedgerLeg[];
  ticketStatus: "PENDING" | "SETTLED" | "ABSTAIN";
  settledAt: string | null;
  ticketPnl: number | null;
  survived: boolean | null;
}

export interface StepTierStats {
  tier: 2 | 3 | 4 | 5;
  played: number;
  abstained: number;
  settled: number;
  survived: number;
  survivalRatePct: number | null;
  profitable: number;
  flatRoiPct: number | null;
  totalPnlU: number;
}

export interface StepLedgerSummary {
  updatedAt: string;
  totalTickets: number;
  settledTickets: number;
  pendingTickets: number;
  byTier: {
    "2": StepTierStats;
    "3": StepTierStats;
    "4": StepTierStats;
    "5": StepTierStats;
  };
  recentTickets: StepLedgerTicket[];
}

const memoryStepLedgerByPath = new Map<string, StepLedgerTicket[]>();

function resolveStepLedgerPath(): string {
  const configured = process.env.MEBALL_STEP_LEDGER_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), "meball", "step_ledger.jsonl");
  }
  const repoDataDir = path.resolve(process.cwd(), "..", "..", "data");
  if (fs.existsSync(repoDataDir)) {
    return path.join(repoDataDir, "experiments", "step_ledger.jsonl");
  }
  return path.resolve(process.cwd(), "data", "experiments", "step_ledger.jsonl");
}

function readStepTickets(filePath: string): StepLedgerTicket[] {
  try {
    if (!fs.existsSync(filePath)) {
      return memoryStepLedgerByPath.get(filePath)?.map((t) => ({ ...t })) ?? [];
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const out: StepLedgerTicket[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as StepLedgerTicket;
        if (parsed && typeof parsed.stepKey === "string") {
          out.push(parsed);
        }
      } catch {
        // ignore malformed line
      }
    }
    memoryStepLedgerByPath.set(filePath, out);
    return out;
  } catch {
    return memoryStepLedgerByPath.get(filePath)?.map((t) => ({ ...t })) ?? [];
  }
}

function writeStepTickets(filePath: string, tickets: StepLedgerTicket[]): void {
  memoryStepLedgerByPath.set(filePath, tickets.map((t) => ({ ...t })));
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const body = tickets.map((t) => JSON.stringify(t)).join("\n") + (tickets.length > 0 ? "\n" : "");
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, body, "utf-8");
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Graceful fallback to memory
  }
}

export function gradeStepLegOutcome(
  leg: StepLeg,
  homeScore: number,
  awayScore: number
): { grade: Exclude<GradeHdp, "PENDING" | null>; legMultiplier: number } {
  if (leg.market === "1X2") {
    let win = false;
    if (leg.side === "HOME") win = homeScore > awayScore;
    else if (leg.side === "AWAY") win = awayScore > homeScore;
    else if (leg.side === "DRAW") win = homeScore === awayScore;
    else if (leg.side === "1X") win = homeScore >= awayScore;
    else if (leg.side === "X2") win = awayScore >= homeScore;
    return { grade: win ? "FULL_WIN" : "FULL_LOSS", legMultiplier: win ? leg.odds : 0.0 };
  }

  if (leg.market === "OU") {
    const total = homeScore + awayScore;
    const win = leg.side === "OVER_2_5" ? total >= 3 : total <= 2;
    return { grade: win ? "FULL_WIN" : "FULL_LOSS", legMultiplier: win ? leg.odds : 0.0 };
  }

  const diff = (leg.side === "HOME" ? homeScore - awayScore : awayScore - homeScore) + leg.line;
  if (diff > 0.25 + 1e-9) {
    return { grade: "FULL_WIN", legMultiplier: leg.odds };
  }
  if (Math.abs(diff - 0.25) <= 1e-9) {
    return { grade: "HALF_WIN", legMultiplier: Number(((1.0 + leg.odds) / 2.0).toFixed(4)) };
  }
  if (Math.abs(diff) <= 1e-9) {
    return { grade: "PUSH", legMultiplier: 1.0 };
  }
  if (Math.abs(diff + 0.25) <= 1e-9) {
    return { grade: "HALF_LOSS", legMultiplier: 0.5 };
  }
  return { grade: "FULL_LOSS", legMultiplier: 0.0 };
}

function toStepLedgerTicket(dateBkk: string, ticket: HandicapStepTicket): StepLedgerTicket {
  const stepKey = `${dateBkk}::STEP_${ticket.tier}`;
  if (ticket.status === "ABSTAIN" || ticket.legs.length === 0) {
    return {
      stepKey,
      dateBkk,
      tier: ticket.tier,
      status: "ABSTAIN",
      combinedMultiplier: null,
      jointSurvivalProbPct: null,
      legs: [],
      ticketStatus: "ABSTAIN",
      settledAt: null,
      ticketPnl: null,
      survived: null,
    };
  }
  return {
    stepKey,
    dateBkk,
    tier: ticket.tier,
    status: "READY",
    combinedMultiplier: ticket.combinedMultiplier,
    jointSurvivalProbPct: ticket.jointSurvivalProbPct,
    legs: ticket.legs.map((leg) => ({
      ...leg,
      grade: "PENDING",
      finalHomeScore: null,
      finalAwayScore: null,
      legMultiplier: null,
    })),
    ticketStatus: "PENDING",
    settledAt: null,
    ticketPnl: null,
    survived: null,
  };
}

export function captureDailySteps(dailySteps: DailyHandicapStepsResponse): { captured: number } {
  const filePath = resolveStepLedgerPath();
  const tickets = readStepTickets(filePath);
  const idxByKey = new Map<string, number>();
  tickets.forEach((t, i) => idxByKey.set(t.stepKey, i));

  let captured = 0;
  const tiers: HandicapStepTicket[] = [
    dailySteps.step2,
    dailySteps.step3,
    dailySteps.step4,
    dailySteps.step5,
  ];

  for (const t of tiers) {
    const next = toStepLedgerTicket(dailySteps.dateBkk, t);
    const existingIdx = idxByKey.get(next.stepKey);
    if (existingIdx === undefined) {
      idxByKey.set(next.stepKey, tickets.length);
      tickets.push(next);
      captured += 1;
    } else {
      const existing = tickets[existingIdx];
      // Upgrade ABSTAIN -> READY if odds/matches arrived later in the day, but never overwrite READY/SETTLED
      if (existing.status === "ABSTAIN" && next.status === "READY") {
        tickets[existingIdx] = next;
        captured += 1;
      }
    }
  }

  if (captured > 0) {
    writeStepTickets(filePath, tickets);
  }
  return { captured };
}

export function reconcileStepTicketsWithSchedule(schedule: LiveScheduleResponse): {
  settled: number;
} {
  const filePath = resolveStepLedgerPath();
  const tickets = readStepTickets(filePath);
  if (tickets.length === 0) return { settled: 0 };

  const byId = new Map<string, LiveMatchItem>();
  for (const m of schedule.matches) {
    byId.set(m.id, m);
  }

  let updatedAny = false;
  let settledTickets = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < tickets.length; i++) {
    const ticket = tickets[i];
    if (ticket.status === "ABSTAIN" || ticket.ticketStatus === "SETTLED") continue;

    let legChanged = false;
    const updatedLegs = ticket.legs.map((leg) => {
      if (leg.grade && leg.grade !== "PENDING") return leg;
      const live = byId.get(leg.matchId);
      if (!live || live.status !== "FINISHED" || live.homeScore === null || live.awayScore === null) {
        return leg;
      }
      const { grade, legMultiplier } = gradeStepLegOutcome(leg, live.homeScore, live.awayScore);
      legChanged = true;
      return {
        ...leg,
        grade,
        finalHomeScore: live.homeScore,
        finalAwayScore: live.awayScore,
        legMultiplier,
      };
    });

    if (!legChanged) continue;
    updatedAny = true;

    const allResolved = updatedLegs.every((l) => l.grade !== "PENDING" && l.legMultiplier !== null);
    if (allResolved) {
      const mult = updatedLegs.reduce((acc, l) => acc * (l.legMultiplier ?? 0), 1.0);
      const pnl = Number((mult - 1.0).toFixed(4));
      const survived = updatedLegs.every((l) => l.grade !== "FULL_LOSS");
      tickets[i] = {
        ...ticket,
        legs: updatedLegs,
        ticketStatus: "SETTLED",
        settledAt: nowIso,
        ticketPnl: pnl,
        survived,
      };
      settledTickets += 1;
    } else {
      tickets[i] = {
        ...ticket,
        legs: updatedLegs,
      };
    }
  }

  if (updatedAny) {
    writeStepTickets(filePath, tickets);
  }
  return { settled: settledTickets };
}

function buildTierStats(tier: 2 | 3 | 4 | 5, tickets: StepLedgerTicket[]): StepTierStats {
  const tierTickets = tickets.filter((t) => t.tier === tier);
  const abstained = tierTickets.filter((t) => t.status === "ABSTAIN").length;
  const playedTickets = tierTickets.filter((t) => t.status === "READY");
  const settled = playedTickets.filter((t) => t.ticketStatus === "SETTLED");
  const survived = settled.filter((t) => t.survived === true).length;
  const profitable = settled.filter((t) => (t.ticketPnl ?? -1) > 0).length;
  const totalPnl = settled.reduce((acc, t) => acc + (t.ticketPnl ?? 0), 0);

  return {
    tier,
    played: playedTickets.length,
    abstained,
    settled: settled.length,
    survived,
    survivalRatePct:
      settled.length > 0 ? Number(((survived / settled.length) * 100).toFixed(1)) : null,
    profitable,
    flatRoiPct:
      settled.length > 0 ? Number(((totalPnl / settled.length) * 100).toFixed(2)) : null,
    totalPnlU: Number(totalPnl.toFixed(2)),
  };
}

export function summarizeStepTickets(tickets: StepLedgerTicket[]): StepLedgerSummary {
  const settledTickets = tickets.filter((t) => t.ticketStatus === "SETTLED").length;
  const pendingTickets = tickets.filter((t) => t.ticketStatus === "PENDING").length;

  let latestIso: string | null = null;
  for (const t of tickets) {
    const ts = t.settledAt ?? `${t.dateBkk}T00:00:00.000Z`;
    if (!latestIso || ts > latestIso) latestIso = ts;
  }

  const sortedRecent = [...tickets]
    .filter((t) => t.status === "READY")
    .sort((a, b) => b.dateBkk.localeCompare(a.dateBkk) || a.tier - b.tier)
    .slice(0, 15);

  return {
    updatedAt: latestIso ?? new Date().toISOString(),
    totalTickets: tickets.filter((t) => t.status === "READY").length,
    settledTickets,
    pendingTickets,
    byTier: {
      "2": buildTierStats(2, tickets),
      "3": buildTierStats(3, tickets),
      "4": buildTierStats(4, tickets),
      "5": buildTierStats(5, tickets),
    },
    recentTickets: sortedRecent,
  };
}

export function getStepLedgerSummary(): StepLedgerSummary {
  const filePath = resolveStepLedgerPath();
  return summarizeStepTickets(readStepTickets(filePath));
}

function toSupabaseRecord(t: StepLedgerTicket): StepLedgerRecord {
  return {
    stepKey: t.stepKey,
    dateBkk: t.dateBkk,
    tier: t.tier,
    status: t.status,
    combinedMultiplier: t.combinedMultiplier,
    jointSurvivalProbPct: t.jointSurvivalProbPct,
    legs: t.legs,
    ticketStatus: t.ticketStatus,
    settledAt: t.settledAt,
    ticketPnl: t.ticketPnl,
  };
}

function fromSupabaseRecord(r: StepLedgerRecord): StepLedgerTicket {
  const legs = (r.legs as StepLedgerLeg[]) ?? [];
  const survived =
    r.ticketStatus === "SETTLED" ? legs.every((l) => l.grade !== "FULL_LOSS") : null;
  return {
    stepKey: r.stepKey,
    dateBkk: r.dateBkk,
    tier: r.tier,
    status: r.status,
    combinedMultiplier: r.combinedMultiplier,
    jointSurvivalProbPct: r.jointSurvivalProbPct,
    legs,
    ticketStatus: r.ticketStatus,
    settledAt: r.settledAt,
    ticketPnl: r.ticketPnl,
    survived,
  };
}

export async function loadMergedStepTickets(): Promise<{
  filePath: string;
  tickets: StepLedgerTicket[];
}> {
  const filePath = resolveStepLedgerPath();
  const local = readStepTickets(filePath);
  if (!isSupabaseConfigured()) return { filePath, tickets: local };

  const remoteRows = await fetchSupabaseStepTickets();
  if (!remoteRows) return { filePath, tickets: local };

  const byKey = new Map<string, StepLedgerTicket>();
  for (const t of local) byKey.set(t.stepKey, t);
  for (const r of remoteRows.map(fromSupabaseRecord)) {
    const existing = byKey.get(r.stepKey);
    if (!existing) {
      byKey.set(r.stepKey, r);
    } else if (r.ticketStatus === "SETTLED" && existing.ticketStatus !== "SETTLED") {
      byKey.set(r.stepKey, r);
    } else if (existing.status === "ABSTAIN" && r.status === "READY") {
      byKey.set(r.stepKey, r);
    }
  }
  const merged = Array.from(byKey.values());
  writeStepTickets(filePath, merged);
  return { filePath, tickets: merged };
}

export async function getStepLedgerSummaryAsync(): Promise<StepLedgerSummary> {
  const { tickets } = await loadMergedStepTickets();
  return summarizeStepTickets(tickets);
}

export async function captureDailyStepsAsync(
  dailySteps: DailyHandicapStepsResponse
): Promise<{ captured: number; supabaseSynced: boolean }> {
  await loadMergedStepTickets();
  const res = captureDailySteps(dailySteps);
  let supabaseSynced = false;
  if (isSupabaseConfigured()) {
    const tickets = readStepTickets(resolveStepLedgerPath());
    if (tickets.length > 0) {
      supabaseSynced = await upsertSupabaseStepTickets(tickets.map(toSupabaseRecord));
    }
  }
  return { ...res, supabaseSynced };
}

export async function reconcileStepTicketsWithScheduleAsync(
  schedule: LiveScheduleResponse
): Promise<{ settled: number; supabaseSynced: boolean }> {
  await loadMergedStepTickets();
  const res = reconcileStepTicketsWithSchedule(schedule);
  let supabaseSynced = false;
  if (isSupabaseConfigured()) {
    const tickets = readStepTickets(resolveStepLedgerPath());
    if (tickets.length > 0) {
      supabaseSynced = await upsertSupabaseStepTickets(tickets.map(toSupabaseRecord));
    }
  }
  return { ...res, supabaseSynced };
}
