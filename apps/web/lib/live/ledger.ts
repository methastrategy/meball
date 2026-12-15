import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { grade1x2Outcome, gradeHandicapOutcome, type Grade1x2, type GradeHdp } from "./picks";
import type { LiveMatchItem, LiveScheduleResponse } from "./schedule";
import {
  fetchSupabaseLedgerEntries,
  isSupabaseConfigured,
  upsertSupabaseLedgerEntries,
} from "./supabaseStore";
import type { MatchVerdict } from "./verdict";

export interface PaperLedgerEntry {
  matchId: string;
  dateBkk: string;
  leagueCode: string;
  homeName: string;
  awayName: string;
  kickoffUtc: string;
  capturedAt: string;
  dataSource: MatchVerdict["quant"]["dataSource"];
  verdict1x2: MatchVerdict["verdict1x2"] & { capturedOdds?: number | null };
  verdictHandicap: MatchVerdict["verdictHandicap"] & { capturedOdds?: number | null };
  probs1x2: MatchVerdict["quant"]["probs1x2"];
  marketDevig1x2: MatchVerdict["quant"]["marketDevig1x2"];
  valueEdge: MatchVerdict["quant"]["valueEdge"];
  status: "PENDING" | "SETTLED";
  settledAt: string | null;
  finalHomeScore: number | null;
  finalAwayScore: number | null;
  grade1x2: Grade1x2;
  gradeHandicap: GradeHdp;
  flatPnl1x2: number | null;
  positiveEvPnl?: number | null;
  brier1x2: number | null;
  logLoss1x2: number | null;
  closingOdds1x2?: number | null;
  closingOddsHdp?: number | null;
  clv1x2Pct?: number | null;
  clvHdpPct?: number | null;
}

interface LedgerLeagueMetrics {
  leagueCode: string;
  settled: number;
  wins1x2: number;
  losses1x2: number;
  winRatePct: number | null;
  flatRoiPct: number | null;
  avgClv1x2Pct: number | null;
}

export interface PaperLedgerSummary {
  ledgerPath: string;
  updatedAt: string;
  totalCaptured: number;
  settled: number;
  pending: number;
  wins1x2: number;
  losses1x2: number;
  hitRate1x2Pct: number | null;
  flatRoi1x2Pct: number | null;
  positiveEvSettled: number;
  positiveEvRoiPct: number | null;
  avgBrier: number | null;
  avgLogLoss: number | null;
  avgClv1x2Pct: number | null;
  equityCurve: Array<{ dateBkk: string; cumulativePnl: number; settledCount: number }>;
  byLeague: LedgerLeagueMetrics[];
  recentEntries: PaperLedgerEntry[];
}

const memoryLedgerByPath = new Map<string, PaperLedgerEntry[]>();

function resolveLedgerPath(): string {
  const configured = process.env.MEBALL_LEDGER_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  }
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), "meball", "paper_ledger.jsonl");
  }
  const repoDataDir = path.resolve(process.cwd(), "..", "..", "data");
  if (fs.existsSync(repoDataDir)) {
    return path.join(repoDataDir, "experiments", "paper_ledger.jsonl");
  }
  return path.resolve(process.cwd(), "data", "experiments", "paper_ledger.jsonl");
}

function readLedgerEntries(filePath: string): PaperLedgerEntry[] {
  try {
    if (!fs.existsSync(filePath)) {
      return memoryLedgerByPath.get(filePath)?.map((e) => ({ ...e })) ?? [];
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const entries: PaperLedgerEntry[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as PaperLedgerEntry;
        if (parsed && typeof parsed.matchId === "string") {
          entries.push(parsed);
        }
      } catch {
        // Ignore malformed lines
      }
    }
    memoryLedgerByPath.set(filePath, entries);
    return entries;
  } catch {
    return memoryLedgerByPath.get(filePath)?.map((e) => ({ ...e })) ?? [];
  }
}

function writeLedgerEntries(filePath: string, entries: PaperLedgerEntry[]): void {
  memoryLedgerByPath.set(filePath, entries.map((e) => ({ ...e })));
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const body = entries.map((e) => JSON.stringify(e)).join("\n") + (entries.length > 0 ? "\n" : "");
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, body, "utf-8");
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Graceful fallback to in-memory ledger on read-only environments
  }
}

function toDummyLiveMatchItem(entry: PaperLedgerEntry, live: LiveMatchItem): LiveMatchItem {
  return {
    ...live,
    verdict: {
      verdict1x2: entry.verdict1x2,
      verdictHandicap: entry.verdictHandicap,
      isRecommended: true,
      pickTag: entry.valueEdge?.isPositiveEv ? "VALUE_EV" : null,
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
  };
}

function validOdds(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 1 ? value : null;
}

function oddsFor1x2(quotes: LiveMatchItem["marketOdds"], side: PaperLedgerEntry["verdict1x2"]["side"]) {
  if (side === "HOME") return validOdds(quotes?.homeOdds);
  if (side === "DRAW") return validOdds(quotes?.drawOdds);
  if (side === "AWAY") return validOdds(quotes?.awayOdds);
  return null;
}

function closingLineSide(pick: PaperLedgerEntry["verdict1x2"], edge: PaperLedgerEntry["valueEdge"]) {
  return pick.side ?? (edge?.isPositiveEv ? edge.bestSide ?? undefined : undefined);
}

function oddsForHdp(quotes: LiveMatchItem["marketOdds"], pick: PaperLedgerEntry["verdictHandicap"]) {
  if (!quotes || quotes.spreadLine === null || pick.status !== "PICK") return null;
  if (pick.side === "HOME" && pick.line === quotes.spreadLine) return validOdds(quotes.spreadHomeOdds);
  if (pick.side === "AWAY" && pick.line === -quotes.spreadLine) return validOdds(quotes.spreadAwayOdds);
  return null;
}

function closingLineValue(captured: number | null | undefined, closing: number | null): number | null {
  const price = validOdds(captured);
  return price !== null && closing !== null ? Number(((price / closing - 1) * 100).toFixed(2)) : null;
}

export function captureUpcomingPicks(schedule: LiveScheduleResponse): {
  captured: number;
  skippedExisting: number;
} {
  const filePath = resolveLedgerPath();
  const entries = readLedgerEntries(filePath);
  const existingIds = new Set(entries.map((e) => e.matchId));

  let captured = 0;
  let skippedExisting = 0;
  const nowIso = new Date().toISOString();
  const capturedAtMs = Date.parse(nowIso);

  for (const m of schedule.matches) {
    if (m.status !== "UPCOMING" || !(Date.parse(m.kickoffUtc) > capturedAtMs)) continue;
    const isPositiveEv = m.verdict.quant.valueEdge?.isPositiveEv === true;
    if (!m.verdict.isRecommended && !isPositiveEv) continue;

    if (existingIds.has(m.id)) {
      skippedExisting += 1;
      continue;
    }

    existingIds.add(m.id);
    entries.push({
      matchId: m.id,
      dateBkk: m.dateBkk,
      leagueCode: m.leagueCode,
      homeName: m.homeName,
      awayName: m.awayName,
      kickoffUtc: m.kickoffUtc,
      capturedAt: nowIso,
      dataSource: m.verdict.quant.dataSource,
      verdict1x2: {
        ...m.verdict.verdict1x2,
        capturedOdds: oddsFor1x2(m.marketOdds, closingLineSide(m.verdict.verdict1x2, m.verdict.quant.valueEdge)),
      },
      verdictHandicap: {
        ...m.verdict.verdictHandicap,
        capturedOdds: oddsForHdp(m.marketOdds, m.verdict.verdictHandicap),
      },
      probs1x2: m.verdict.quant.probs1x2,
      marketDevig1x2: m.verdict.quant.marketDevig1x2,
      valueEdge: m.verdict.quant.valueEdge,
      status: "PENDING",
      settledAt: null,
      finalHomeScore: null,
      finalAwayScore: null,
      grade1x2: null,
      gradeHandicap: null,
      flatPnl1x2: null,
      positiveEvPnl: null,
      brier1x2: null,
      logLoss1x2: null,
    });
    captured += 1;
  }

  if (captured > 0) {
    writeLedgerEntries(filePath, entries);
  }
  return { captured, skippedExisting };
}

export function reconcileLedgerWithSchedule(schedule: LiveScheduleResponse): {
  settled: number;
} {
  const filePath = resolveLedgerPath();
  const entries = readLedgerEntries(filePath);
  if (entries.length === 0) return { settled: 0 };

  const byId = new Map<string, LiveMatchItem>();
  for (const m of schedule.matches) {
    byId.set(m.id, m);
  }

  let settled = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.status === "SETTLED") continue;
    const live = byId.get(entry.matchId);
    if (!live || live.status !== "FINISHED" || live.homeScore === null || live.awayScore === null) {
      continue;
    }

    const gradedItem = toDummyLiveMatchItem(entry, live);
    const grade1x2 = grade1x2Outcome(gradedItem);
    const gradeHandicap = gradeHandicapOutcome(gradedItem);

    // Compute Brier & Log Loss for 1X2 if probs1x2 exists
    let brier1x2: number | null = null;
    let logLoss1x2: number | null = null;
    const actualIdx = live.homeScore > live.awayScore ? 0 : live.homeScore === live.awayScore ? 1 : 2;
    if (entry.probs1x2) {
      const pVec = [entry.probs1x2.home, entry.probs1x2.draw, entry.probs1x2.away];
      const yVec = [actualIdx === 0 ? 1 : 0, actualIdx === 1 ? 1 : 0, actualIdx === 2 ? 1 : 0];
      brier1x2 = Number(
        (
          (pVec[0] - yVec[0]) ** 2 +
          (pVec[1] - yVec[1]) ** 2 +
          (pVec[2] - yVec[2]) ** 2
        ).toFixed(5)
      );
      const pActual = Math.max(1e-12, Math.min(1 - 1e-12, pVec[actualIdx]));
      logLoss1x2 = Number((-Math.log(pActual)).toFixed(5));
    }

    let flatPnl1x2: number | null = null;
    if (grade1x2 === "WIN" || grade1x2 === "LOSS") {
      let impliedOdds: number | null = null;
      if (
        entry.valueEdge?.decimalOdds &&
        entry.valueEdge.bestSide &&
        entry.valueEdge.bestSide === entry.verdict1x2.side
      ) {
        impliedOdds = entry.valueEdge.decimalOdds;
      } else if (entry.probs1x2 && entry.verdict1x2.side) {
        const pMap: Record<string, number> = {
          HOME: entry.probs1x2.home,
          DRAW: entry.probs1x2.draw,
          AWAY: entry.probs1x2.away,
          "1X": entry.probs1x2.home + entry.probs1x2.draw,
          X2: entry.probs1x2.away + entry.probs1x2.draw,
        };
        const p = pMap[entry.verdict1x2.side];
        if (p && p > 0.01) impliedOdds = 1.0 / p;
      }
      if (impliedOdds && impliedOdds > 1.0) {
        flatPnl1x2 = Number((grade1x2 === "WIN" ? impliedOdds - 1.0 : -1.0).toFixed(4));
      }
    }

    let positiveEvPnl: number | null = null;
    if (
      entry.valueEdge?.isPositiveEv &&
      entry.valueEdge.bestSide &&
      typeof entry.valueEdge.decimalOdds === "number" &&
      entry.valueEdge.decimalOdds > 1.0
    ) {
      const evWon =
        (entry.valueEdge.bestSide === "HOME" && live.homeScore > live.awayScore) ||
        (entry.valueEdge.bestSide === "DRAW" && live.homeScore === live.awayScore) ||
        (entry.valueEdge.bestSide === "AWAY" && live.awayScore > live.homeScore);
      positiveEvPnl = Number((evWon ? entry.valueEdge.decimalOdds - 1.0 : -1.0).toFixed(4));
    }

    const side = closingLineSide(entry.verdict1x2, entry.valueEdge);
    const capturedOdds1x2 = entry.verdict1x2.capturedOdds ??
      (side && side === entry.valueEdge?.bestSide ? entry.valueEdge.decimalOdds : null);
    const closingOdds1x2 = oddsFor1x2(live.closingOdds, side);
    const closingOddsHdp = oddsForHdp(live.closingOdds, entry.verdictHandicap);
    entries[i] = {
      ...entry,
      status: "SETTLED",
      settledAt: nowIso,
      finalHomeScore: live.homeScore,
      finalAwayScore: live.awayScore,
      grade1x2,
      gradeHandicap,
      flatPnl1x2,
      positiveEvPnl,
      brier1x2,
      logLoss1x2,
      closingOdds1x2,
      closingOddsHdp,
      clv1x2Pct: closingLineValue(capturedOdds1x2, closingOdds1x2),
      clvHdpPct: closingLineValue(entry.verdictHandicap.capturedOdds, closingOddsHdp),
    };
    settled += 1;
  }

  if (settled > 0) {
    writeLedgerEntries(filePath, entries);
  }
  return { settled };
}

export function getLedgerEntriesMap(): Map<string, PaperLedgerEntry> {
  const filePath = resolveLedgerPath();
  const entries = readLedgerEntries(filePath);
  const map = new Map<string, PaperLedgerEntry>();
  for (const entry of entries) {
    map.set(entry.matchId, entry);
  }
  return map;
}

export function summarizeLedgerEntries(
  entries: PaperLedgerEntry[],
  ledgerPath: string
): PaperLedgerSummary {
  let settledCount = 0;
  let pendingCount = 0;
  let wins1x2 = 0;
  let losses1x2 = 0;
  let pnlSum = 0;
  let pnlCount = 0;
  let posEvCount = 0;
  let posEvPnlSum = 0;
  let brierSum = 0;
  let brierCount = 0;
  let llSum = 0;
  let llCount = 0;
  const days = new Map<string, { pnl: number; settled: number }>();
  const leagues = new Map<string, {
    settled: number; wins: number; losses: number;
    pnl: number; pnlCount: number; clv: number; clvCount: number;
  }>();
  let clvSum = 0;
  let clvCount = 0;

  for (const e of entries) {
    if (e.status === "SETTLED") {
      const day = days.get(e.dateBkk) ?? { pnl: 0, settled: 0 };
      day.settled += 1;
      days.set(e.dateBkk, day);
      const league = leagues.get(e.leagueCode) ??
        { settled: 0, wins: 0, losses: 0, pnl: 0, pnlCount: 0, clv: 0, clvCount: 0 };
      league.settled += 1;
      leagues.set(e.leagueCode, league);
      settledCount += 1;
      if (e.grade1x2 === "WIN") {
        wins1x2 += 1;
        league.wins += 1;
      } else if (e.grade1x2 === "LOSS") {
        losses1x2 += 1;
        league.losses += 1;
      }

      if (typeof e.flatPnl1x2 === "number" && Number.isFinite(e.flatPnl1x2)) {
        pnlSum += e.flatPnl1x2;
        pnlCount += 1;
        day.pnl += e.flatPnl1x2;
        league.pnl += e.flatPnl1x2;
        league.pnlCount += 1;
      }
      if (typeof e.clv1x2Pct === "number" && Number.isFinite(e.clv1x2Pct)) {
        clvSum += e.clv1x2Pct;
        clvCount += 1;
        league.clv += e.clv1x2Pct;
        league.clvCount += 1;
      }
      if (e.valueEdge?.isPositiveEv) {
        const evPnl =
          typeof e.positiveEvPnl === "number"
            ? e.positiveEvPnl
            : e.positiveEvPnl === undefined && typeof e.flatPnl1x2 === "number"
              ? e.flatPnl1x2
              : null;
        if (evPnl !== null) {
          posEvCount += 1;
          posEvPnlSum += evPnl;
        }
      }
      if (typeof e.brier1x2 === "number") {
        brierSum += e.brier1x2;
        brierCount += 1;
      }
      if (typeof e.logLoss1x2 === "number") {
        llSum += e.logLoss1x2;
        llCount += 1;
      }
    } else {
      pendingCount += 1;
    }
  }

  let latestActivityIso: string | null = null;
  for (const e of entries) {
    const ts = e.settledAt ?? e.capturedAt;
    if (ts && (!latestActivityIso || ts > latestActivityIso)) {
      latestActivityIso = ts;
    }
  }

  const dec1x2 = wins1x2 + losses1x2;
  let cumulativePnl = 0;
  const equityCurve = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([dateBkk, day]) => {
    cumulativePnl += day.pnl;
    return { dateBkk, cumulativePnl: Number(cumulativePnl.toFixed(4)), settledCount: day.settled };
  });
  const byLeague = [...leagues].map(([leagueCode, league]) => ({
    leagueCode,
    settled: league.settled,
    wins1x2: league.wins,
    losses1x2: league.losses,
    winRatePct: mean(100 * league.wins, league.wins + league.losses, 1),
    flatRoiPct: mean(100 * league.pnl, league.pnlCount, 2),
    avgClv1x2Pct: mean(league.clv, league.clvCount, 2),
  })).sort((a, b) => b.settled - a.settled || a.leagueCode.localeCompare(b.leagueCode));

  return {
    ledgerPath,
    updatedAt: latestActivityIso ?? new Date().toISOString(),
    totalCaptured: entries.length,
    settled: settledCount,
    pending: pendingCount,
    wins1x2,
    losses1x2,
    hitRate1x2Pct: dec1x2 > 0 ? Number(((wins1x2 / dec1x2) * 100).toFixed(1)) : null,
    flatRoi1x2Pct: pnlCount > 0 ? Number(((pnlSum / pnlCount) * 100).toFixed(2)) : null,
    positiveEvSettled: posEvCount,
    positiveEvRoiPct: posEvCount > 0 ? Number(((posEvPnlSum / posEvCount) * 100).toFixed(2)) : null,
    avgBrier: brierCount > 0 ? Number((brierSum / brierCount).toFixed(5)) : null,
    avgLogLoss: llCount > 0 ? Number((llSum / llCount).toFixed(5)) : null,
    avgClv1x2Pct: mean(clvSum, clvCount, 2),
    equityCurve,
    byLeague,
    recentEntries: entries.slice(-30).reverse(),
  };
}

function mean(sum: number, count: number, decimals: number): number | null {
  return count > 0 ? Number((sum / count).toFixed(decimals)) : null;
}

export function getLedgerSummary(): PaperLedgerSummary {
  const filePath = resolveLedgerPath();
  const entries = readLedgerEntries(filePath);
  return summarizeLedgerEntries(entries, filePath);
}

function mergeEntries(localEntries: PaperLedgerEntry[], remoteEntries: PaperLedgerEntry[]): PaperLedgerEntry[] {
  const byId = new Map<string, PaperLedgerEntry>();
  for (const e of localEntries) byId.set(e.matchId, e);
  for (const r of remoteEntries) {
    const existing = byId.get(r.matchId);
    if (!existing) {
      byId.set(r.matchId, r);
    } else if (r.status === "SETTLED" && existing.status !== "SETTLED") {
      byId.set(r.matchId, r);
    } else if (r.status === "SETTLED" && existing.status === "SETTLED") {
      byId.set(r.matchId, {
        ...existing,
        closingOdds1x2: existing.closingOdds1x2 ?? r.closingOdds1x2,
        closingOddsHdp: existing.closingOddsHdp ?? r.closingOddsHdp,
        clv1x2Pct: existing.clv1x2Pct ?? r.clv1x2Pct,
        clvHdpPct: existing.clvHdpPct ?? r.clvHdpPct,
      });
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}

export async function loadMergedLedgerEntries(): Promise<{
  filePath: string;
  entries: PaperLedgerEntry[];
}> {
  const filePath = resolveLedgerPath();
  const local = readLedgerEntries(filePath);
  if (!isSupabaseConfigured()) {
    return { filePath, entries: local };
  }
  const remote = await fetchSupabaseLedgerEntries();
  if (!remote) {
    return { filePath, entries: local };
  }
  const merged = mergeEntries(readLedgerEntries(filePath), remote);
  writeLedgerEntries(filePath, merged);
  return { filePath, entries: merged };
}

export async function getLedgerSummaryAsync(): Promise<PaperLedgerSummary> {
  const { filePath, entries } = await loadMergedLedgerEntries();
  return summarizeLedgerEntries(entries, isSupabaseConfigured() ? `supabase+local:${filePath}` : filePath);
}

export async function getLedgerEntriesMapAsync(): Promise<Map<string, PaperLedgerEntry>> {
  const { entries } = await loadMergedLedgerEntries();
  const map = new Map<string, PaperLedgerEntry>();
  for (const entry of entries) {
    map.set(entry.matchId, entry);
  }
  return map;
}

export async function captureUpcomingPicksAsync(
  schedule: LiveScheduleResponse
): Promise<{ captured: number; skippedExisting: number; supabaseSynced: boolean }> {
  await loadMergedLedgerEntries();
  const res = captureUpcomingPicks(schedule);
  let supabaseSynced = false;
  if (isSupabaseConfigured()) {
    const filePath = resolveLedgerPath();
    const entries = readLedgerEntries(filePath);
    if (entries.length > 0) {
      supabaseSynced = await upsertSupabaseLedgerEntries(entries);
    }
  }
  return { ...res, supabaseSynced };
}

export async function reconcileLedgerWithScheduleAsync(
  schedule: LiveScheduleResponse
): Promise<{ settled: number; supabaseSynced: boolean }> {
  await loadMergedLedgerEntries();
  const res = reconcileLedgerWithSchedule(schedule);
  let supabaseSynced = false;
  if (isSupabaseConfigured()) {
    const filePath = resolveLedgerPath();
    const entries = readLedgerEntries(filePath);
    if (entries.length > 0) {
      supabaseSynced = await upsertSupabaseLedgerEntries(entries);
    }
  }
  return { ...res, supabaseSynced };
}
