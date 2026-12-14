import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import {
  isEligibleSettledSchedule,
  readSettledScheduleCache,
  writeSettledScheduleCache,
} from "../lib/live/cache";
import {
  captureUpcomingPicks,
  getLedgerSummary,
  reconcileLedgerWithSchedule,
} from "../lib/live/ledger";
import type { LiveScheduleResponse } from "../lib/live/schedule";
import { computeSilentVerdict } from "../lib/live/verdict";

test.describe("Resilience, Quota-Cache & Paper-Trading Shadow Ledger", () => {
  test("Settled-day cache persists past dates, rejects path traversal, and skips live/today dates", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-cache-"));
    const prevCacheDir = process.env.MEBALL_LIVE_CACHE_DIR;
    process.env.MEBALL_LIVE_CACHE_DIR = tmpDir;

    try {
      const samplePayload: LiveScheduleResponse = {
        date: "2025-01-01",
        updatedAt: "2025-01-02T00:00:00.000Z",
        counts: { total: 1, live: 0, upcoming: 0, finished: 1, picks: 0 },
        matches: [
          {
            id: "espn_test_1",
            leagueCode: "EPL",
            leagueNameEn: "Premier League",
            leagueNameTh: "พรีเมียร์ลีก",
            homeName: "Arsenal",
            homeShort: "ARS",
            homeLogo: null,
            awayName: "Chelsea",
            awayShort: "CHE",
            awayLogo: null,
            kickoffUtc: "2025-01-01T15:00:00Z",
            kickoffTimeBkk: "22:00",
            dateBkk: "2025-01-01",
            status: "FINISHED",
            minuteDisplay: "FT",
            homeScore: 2,
            awayScore: 1,
            venue: "Emirates",
            verdict: computeSilentVerdict({
              homeName: "Arsenal",
              homeShort: "ARS",
              awayName: "Chelsea",
              awayShort: "CHE",
              homeElo: 1760,
              awayElo: 1680,
            }),
          },
        ],
      };

      expect(isEligibleSettledSchedule("2025-01-01", "2025-01-02", samplePayload)).toBe(true);
      expect(isEligibleSettledSchedule("2025-01-02", "2025-01-02", samplePayload)).toBe(false);

      writeSettledScheduleCache("2025-01-01", samplePayload);
      const hit = readSettledScheduleCache("2025-01-01");
      expect(hit).not.toBeNull();
      expect(hit?.matches).toHaveLength(1);
      expect(hit?.matches[0].homeName).toBe("Arsenal");

      // Path traversal must be rejected
      expect(readSettledScheduleCache("../../etc/passwd")).toBeNull();
    } finally {
      if (prevCacheDir === undefined) delete process.env.MEBALL_LIVE_CACHE_DIR;
      else process.env.MEBALL_LIVE_CACHE_DIR = prevCacheDir;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Shadow ledger captures upcoming picks idempotently and reconciles finished results", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-ledger-"));
    const ledgerFile = path.join(tmpDir, "paper_ledger.jsonl");
    const prevLedgerPath = process.env.MEBALL_LEDGER_PATH;
    process.env.MEBALL_LEDGER_PATH = ledgerFile;

    try {
      const verdict = computeSilentVerdict({
        leagueCode: "EPL",
        homeName: "Man City",
        homeShort: "MCI",
        awayName: "Everton",
        awayShort: "EVE",
        homeElo: 1850,
        awayElo: 1500,
        homeOdds: 1.35,
        drawOdds: 5.2,
        awayOdds: 9.0,
        spreadLine: -1.5,
      });
      expect(verdict.isRecommended).toBe(true);

      const upcomingSchedule: LiveScheduleResponse = {
        date: "2026-12-14",
        updatedAt: "2026-12-14T03:00:00.000Z",
        counts: { total: 1, live: 0, upcoming: 1, finished: 0, picks: 1 },
        matches: [
          {
            id: "espn_ledger_test_1",
            leagueCode: "EPL",
            leagueNameEn: "Premier League",
            leagueNameTh: "พรีเมียร์ลีก",
            homeName: "Man City",
            homeShort: "MCI",
            homeLogo: null,
            awayName: "Everton",
            awayShort: "EVE",
            awayLogo: null,
            kickoffUtc: "2026-12-14T20:00:00Z",
            kickoffTimeBkk: "03:00",
            dateBkk: "2026-12-14",
            status: "UPCOMING",
            minuteDisplay: "03:00",
            homeScore: null,
            awayScore: null,
            venue: "Etihad Stadium",
            verdict,
          },
        ],
      };

      const firstCap = captureUpcomingPicks(upcomingSchedule);
      expect(firstCap).toEqual({ captured: 1, skippedExisting: 0 });

      // Idempotent second call must skip existing without overwriting
      const secondCap = captureUpcomingPicks(upcomingSchedule);
      expect(secondCap).toEqual({ captured: 0, skippedExisting: 1 });

      const pendingSummary = getLedgerSummary();
      expect(pendingSummary.totalCaptured).toBe(1);
      expect(pendingSummary.pending).toBe(1);
      expect(pendingSummary.settled).toBe(0);

      // Reconcile once match finishes 3-0
      const finishedSchedule: LiveScheduleResponse = {
        ...upcomingSchedule,
        counts: { total: 1, live: 0, upcoming: 0, finished: 1, picks: 1 },
        matches: [
          {
            ...upcomingSchedule.matches[0],
            status: "FINISHED",
            minuteDisplay: "FT",
            homeScore: 3,
            awayScore: 0,
          },
        ],
      };

      const rec = reconcileLedgerWithSchedule(finishedSchedule);
      expect(rec).toEqual({ settled: 1 });

      const finalSummary = getLedgerSummary();
      expect(finalSummary.settled).toBe(1);
      expect(finalSummary.pending).toBe(0);
      expect(finalSummary.wins1x2).toBe(1);
      expect(finalSummary.hitRate1x2Pct).toBe(100);
      expect(finalSummary.avgBrier).not.toBeNull();
      expect(finalSummary.avgLogLoss).not.toBeNull();
    } finally {
      if (prevLedgerPath === undefined) delete process.env.MEBALL_LEDGER_PATH;
      else process.env.MEBALL_LEDGER_PATH = prevLedgerPath;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("API resilience: /api/v1/live/ledger and /api/v1/live/match/[id] headers & validation", async ({
    request,
  }) => {
    const ledgerRes = await request.get("/api/v1/live/ledger");
    expect(ledgerRes.status()).toBe(200);
    expect(ledgerRes.headers()["cache-control"]).toContain("no-store");
    const ledgerJson = await ledgerRes.json();
    expect(typeof ledgerJson.totalCaptured).toBe("number");
    expect(Array.isArray(ledgerJson.recentEntries)).toBe(true);

    const badMatchRes = await request.get("/api/v1/live/match/bad$id");
    expect(badMatchRes.status()).toBe(400);

    const missingMatchRes = await request.get("/api/v1/live/match/fd_999999?league=EPL&status=FINISHED");
    expect(missingMatchRes.status()).toBe(200);
    expect(missingMatchRes.headers()["cache-control"]).not.toContain("3600");
  });
});
