import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  getLedgerEntriesMap,
  getLedgerSummary,
  reconcileLedgerWithSchedule,
  refreshClosingOddsForPending,
  type PaperLedgerEntry,
} from "../lib/live/ledger";
import { deriveRestDays, type LiveMatchItem, type LiveScheduleResponse } from "../lib/live/schedule";

const now = Date.now();
const stamp = (offset: number) => new Date(now + offset).toISOString();
const old = stamp(-30_000);
const future = stamp(3_600_000);

function entry(id: string, line: number, odds: number | null = 2.10): PaperLedgerEntry {
  return {
    matchId: id, leagueCode: "EPL", homeName: "Arsenal", awayName: "Chelsea", dateBkk: "2026-12-15",
    kickoffUtc: future, capturedAt: old, dataSource: "ABSTAIN", status: "PENDING",
    verdict1x2: { status: "PICK", side: "HOME", capturedOdds: 2, labelTh: "", labelEn: "" },
    verdictHandicap: { status: "PICK", side: "HOME", line, capturedOdds: odds, labelTh: "", labelEn: "" },
    probs1x2: null, marketDevig1x2: null, valueEdge: null, settledAt: null, finalHomeScore: null,
    finalAwayScore: null, grade1x2: null, gradeHandicap: null, flatPnl1x2: null, brier1x2: null, logLoss1x2: null,
  };
}

function match(e: PaperLedgerEntry, overrides: Partial<LiveMatchItem> = {}): LiveMatchItem {
  return {
    id: e.matchId, leagueCode: e.leagueCode, homeName: e.homeName, awayName: e.awayName, dateBkk: e.dateBkk,
    kickoffUtc: e.kickoffUtc, status: "UPCOMING", homeScore: null, awayScore: null,
    marketOdds: { homeOdds: 1.8, drawOdds: 3.5, awayOdds: 5, spreadLine: e.verdictHandicap.line ?? null, spreadHomeOdds: 2 },
    ...overrides,
  } as LiveMatchItem;
}

function schedule(matches: LiveMatchItem[], updatedAt = stamp(-2_000)): LiveScheduleResponse {
  return {
    date: "2026-12-15", updatedAt, matches,
    counts: { total: matches.length, live: 0, upcoming: 0, finished: 0, picks: 0 },
  };
}

function withLedger(entries: PaperLedgerEntry[], check: () => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-v6-ledger-"));
  const previous = process.env.MEBALL_LEDGER_PATH;
  const file = path.join(dir, "ledger.jsonl");
  process.env.MEBALL_LEDGER_PATH = file;
  fs.writeFileSync(file, entries.map((row) => JSON.stringify(row)).join("\n"));
  try {
    check();
  } finally {
    if (previous === undefined) delete process.env.MEBALL_LEDGER_PATH;
    else process.env.MEBALL_LEDGER_PATH = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("closing odds refresh only an upcoming frozen pick at its original handicap line", () => {
  const pending = entry("pending", -0.25);
  const kickedOff = { ...entry("past", 0), kickoffUtc: stamp(-1_000) };
  const settled = { ...entry("settled", 0), status: "SETTLED" as const };
  const hanging = { ...entry("hanging", 0), status: "PENDING" as const };
  withLedger([pending, kickedOff, settled, hanging], () => {
    expect(refreshClosingOddsForPending(schedule([
      match(pending), match(kickedOff), match(settled), match(hanging, { status: "LIVE" }),
    ]))).toEqual({ closingRefreshed: 1 });
    const first = getLedgerEntriesMap().get("pending")!;
    expect(first).toMatchObject({ closingOdds1x2: 1.8, closingOddsHdp: 2, clv1x2Pct: 11.11, clvHdpPct: 5 });
    expect(first.steam1x2Pct).toBeCloseTo((1 / 1.8 - 1 / 2) * 100);
    expect(first.steamHdpPct).toBeCloseTo((1 / 2 - 1 / 2.10) * 100);
    expect(first.verdict1x2.capturedOdds).toBe(2);
    expect(first.verdictHandicap.capturedOdds).toBe(2.10);
    expect(refreshClosingOddsForPending(schedule([match(pending)], stamp(-3_000))).closingRefreshed).toBe(0);

    const updated = match(pending);
    updated.marketOdds = { ...updated.marketOdds!, homeOdds: 1.7, spreadLine: -0.5, spreadHomeOdds: 1.9 };
    expect(refreshClosingOddsForPending(schedule([updated], stamp(-1_000))).closingRefreshed).toBe(1);
    expect(getLedgerEntriesMap().get("pending")).toMatchObject({ closingOdds1x2: 1.7, closingOddsHdp: 2 });
    reconcileLedgerWithSchedule(schedule([{
      ...updated, status: "FINISHED", homeScore: 2, awayScore: 0, closingOdds: updated.marketOdds,
    }]));
    expect(getLedgerEntriesMap().get("pending")).toMatchObject({
      status: "SETTLED", closingOdds1x2: 1.7, closingOddsHdp: 2, flatPnlHdp: 1.1,
    });
  });
});

test("handicap settlement records all five outcomes, with the fallback only for missing captured odds", () => {
  const rows = [entry("fw", 0.5), entry("hw", 0.25, null), entry("p", 0), entry("hl", -0.25), entry("fl", -0.5)];
  withLedger(rows, () => {
    expect(reconcileLedgerWithSchedule(schedule(rows.map((row) =>
      match(row, { status: "FINISHED", homeScore: 0, awayScore: 0 })
    ))).settled).toBe(5);
    const entries = getLedgerEntriesMap();
    expect([...entries.values()].map((row) => row.gradeHandicap)).toEqual(["FULL_WIN", "HALF_WIN", "PUSH", "HALF_LOSS", "FULL_LOSS"]);
    expect([...entries.values()].map((row) => row.flatPnlHdp)).toEqual([1.1, 0.45, 0, -0.5, -1]);
    const summary = getLedgerSummary();
    expect(summary.flatRoiHdpPct).toBe(1);
    expect(summary.hdpEquityCurve).toEqual([{ dateBkk: "2026-12-15", cumulativePnl: 0.05, settledCount: 5 }]);
    expect(summary.byLeague[0]).toMatchObject({ settledHdp: 5, flatRoiHdpPct: 1, avgClvHdpPct: null });
  });
});

test("rest diagnostics use only finished fixtures observed before the selected kickoff", () => {
  const current = match(entry("next", 0), { dateBkk: "2026-12-15" });
  const prior = (dateBkk: string, homeName: string) => match(entry(homeName, 0), {
    homeName, awayName: "Other", dateBkk, kickoffUtc: stamp(-60_000), status: "FINISHED",
  });
  const history = [
    schedule([prior("2026-12-12", "Arsenal"), prior("2026-12-09", "Chelsea")]),
    schedule([prior("2026-12-14", "Arsenal")], stamp(7_200_000)),
    schedule([prior("2026-12-15", "Chelsea")]),
  ];
  expect(deriveRestDays(current, history)).toEqual({ home: 3, away: 6 });
  expect(deriveRestDays(current, history.slice(1))).toBeUndefined();
});
