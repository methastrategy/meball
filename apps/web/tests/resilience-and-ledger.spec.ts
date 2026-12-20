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
import { LIVE_LEAGUES } from "../lib/live/schedule";
import { clearMemoryOddsCache, getOrFetchLeagueOddsWithCache, ODDS_CACHE_TTL_MS } from "../lib/live/oddsCache";
import { computeRollingEloOverlay, resetRollingEloCache, updateDynamicElo } from "../lib/live/rollingElo";
import { parseTheOddsApiEvent } from "../lib/live/providers";
import { buildDailyHandicapSteps } from "../lib/live/stepBuilder";
import {
  captureDailySteps,
  getStepLedgerSummary,
  gradeStepLegOutcome,
  reconcileStepTicketsWithSchedule,
} from "../lib/live/stepLedger";
import { BLEND_W_MARKET, BLEND_W_MODEL, computeSilentVerdict } from "../lib/live/verdict";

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
        spreadLine: -0.5,
        spreadHomeOdds: 1.85,
        spreadAwayOdds: 2.02,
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
            kickoffUtc: new Date(Date.now() + 3_600_000).toISOString(),
            kickoffTimeBkk: "03:00",
            dateBkk: "2026-12-14",
            status: "UPCOMING",
            minuteDisplay: "03:00",
            homeScore: null,
            awayScore: null,
            venue: "Etihad Stadium",
            verdict: {
              ...verdict,
              verdictHandicap: { status: "PICK", side: "HOME", line: -1.5, labelTh: "MCI -1.5", labelEn: "MCI -1.5" },
            },
            marketOdds: { homeOdds: 1.35, drawOdds: 5.2, awayOdds: 9, spreadLine: -1.5, spreadHomeOdds: 1.9 },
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
            closingOdds: { homeOdds: 1.25, drawOdds: 6, awayOdds: 10, spreadLine: -1.5, spreadHomeOdds: 2 },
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
      expect(finalSummary.avgClv1x2Pct).toBe(8);
      expect(finalSummary.recentEntries[0]).toMatchObject({
        closingOdds1x2: 1.25, closingOddsHdp: 2, clv1x2Pct: 8, clvHdpPct: -5,
      });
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

  test("Rolling Dynamic Elo updates chronologically from settled schedules and respects explicit Elo override", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-rolling-elo-"));
    try {
      const settledFile = path.join(tmpDir, "schedule-2026-12-10.json");
      fs.writeFileSync(
        settledFile,
        JSON.stringify({
          date: "2026-12-10",
          matches: [
            {
              id: "m_elo_2",
              homeName: "Chelsea",
              awayName: "Arsenal",
              kickoffUtc: "2026-12-10T20:00:00Z",
              dateBkk: "2026-12-10",
              status: "FINISHED",
              homeScore: 0,
              awayScore: 2,
            },
            {
              id: "m_elo_1",
              homeName: "Arsenal",
              awayName: "Chelsea",
              kickoffUtc: "2026-12-10T15:00:00Z",
              dateBkk: "2026-12-10",
              status: "FINISHED",
              homeScore: 3,
              awayScore: 0,
            },
            {
              id: "m_elo_upcoming",
              homeName: "Arsenal",
              awayName: "Chelsea",
              kickoffUtc: "2026-12-10T22:00:00Z",
              dateBkk: "2026-12-10",
              status: "UPCOMING",
              homeScore: null,
              awayScore: null,
            },
          ],
        }),
        "utf-8"
      );

      const base = new Map<string, number>([
        ["arsenal", 1700],
        ["chelsea", 1650],
      ]);
      const updated = computeRollingEloOverlay(base, tmpDir);

      // Compute expected sequential result: m_elo_1 (Arsenal 3-0 Chelsea), then m_elo_2 (Chelsea 0-2 Arsenal)
      const [a1, c1] = updateDynamicElo(1700, 1650, 3, 0);
      const [c2, a2] = updateDynamicElo(c1, a1, 0, 2);

      expect(updated.get("arsenal")).toBe(a2);
      expect(updated.get("chelsea")).toBe(c2);
      expect((updated.get("arsenal") ?? 0) > 1700).toBe(true);
      expect((updated.get("chelsea") ?? 0) < 1650).toBe(true);

      // Point-in-Time cutoff (beforeUtc) must exclude matches at or after the cutoff (zero future leakage)
      const beforeSecond = computeRollingEloOverlay(base, tmpDir, "2026-12-10T20:00:00Z");
      expect(beforeSecond.get("arsenal")).toBe(a1);
      expect(beforeSecond.get("chelsea")).toBe(c1);

      const beforeFirst = computeRollingEloOverlay(base, tmpDir, "2026-12-10T15:00:00Z");
      expect(beforeFirst.get("arsenal")).toBe(1700);
      expect(beforeFirst.get("chelsea")).toBe(1650);

      // Explicit homeElo/awayElo must bypass rolling overlay completely
      resetRollingEloCache();
      const explicitVerdict = computeSilentVerdict({
        leagueCode: "EPL",
        homeName: "Arsenal",
        homeShort: "ARS",
        awayName: "Chelsea",
        awayShort: "CHE",
        homeElo: 1555,
        awayElo: 1545,
      });
      expect(explicitVerdict.quant.homeElo).toBe(1555);
      expect(explicitVerdict.quant.awayElo).toBe(1545);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("v3.1 sweep-optimal blend (0.15/0.85), +EV gate, and Dual Strategy pickTag", () => {
    expect(BLEND_W_MODEL).toBe(0.15);
    expect(BLEND_W_MARKET).toBe(0.85);

    // BOTH: High Hit-Rate + +EV Value
    const bothVerdict = computeSilentVerdict({
      leagueCode: "EPL",
      homeName: "Man City",
      homeShort: "MCI",
      awayName: "Sheffield",
      awayShort: "SHU",
      homeElo: 1950,
      awayElo: 1420,
      homeAttack: 1.65,
      homeDefense: 0.68,
      awayAttack: 0.75,
      awayDefense: 1.35,
      baseHomeGoals: 1.5,
      baseAwayGoals: 1.1,
      homeOdds: 1.42,
      drawOdds: 5.0,
      awayOdds: 8.5,
      spreadLine: -1.5,
    });
    expect(bothVerdict.quant.valueEdge?.isPositiveEv).toBe(true);
    expect(bothVerdict.pickTag).toBe("BOTH");

    // VALUE_EV only (P >= 0.35, EV >= 2%, Edge >= 1%, but below 0.70 straight / 0.78 DC)
    const evOnly = computeSilentVerdict({
      leagueCode: "LIGUE_1",
      homeName: "PSG",
      homeShort: "PSG",
      awayName: "Lille",
      awayShort: "LIL",
      homeElo: 1880,
      awayElo: 1580,
      homeAttack: 1.55,
      homeDefense: 0.72,
      awayAttack: 0.95,
      awayDefense: 1.15,
      baseHomeGoals: 1.48,
      baseAwayGoals: 1.12,
      homeOdds: 2.4,
      drawOdds: 3.5,
      awayOdds: 3.1,
      spreadLine: -0.5,
    });
    expect(evOnly.quant.valueEdge?.isPositiveEv).toBe(true);
    expect(evOnly.pickTag).toBe("VALUE_EV");

    // Low probability underdog should NOT pass +EV gate (P < 0.35)
    const lowProbUnderdog = computeSilentVerdict({
      leagueCode: "EPL",
      homeName: "Underdog FC",
      homeShort: "UND",
      awayName: "Giant FC",
      awayShort: "GIA",
      homeElo: 1620,
      awayElo: 1700,
      homeOdds: 8.0,
      drawOdds: 4.5,
      awayOdds: 1.4,
    });
    expect(lowProbUnderdog.quant.valueEdge?.isPositiveEv).toBe(false);
  });

  test("Shadow ledger reconciles standalone +EV picks into positiveEvSettled and positiveEvRoiPct", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-ev-ledger-"));
    const ledgerFile = path.join(tmpDir, "paper_ledger.jsonl");
    const prevLedgerPath = process.env.MEBALL_LEDGER_PATH;
    process.env.MEBALL_LEDGER_PATH = ledgerFile;

    try {
      const evVerdict = computeSilentVerdict({
        leagueCode: "LIGUE_1",
        homeName: "PSG",
        homeShort: "PSG",
        awayName: "Lille",
        awayShort: "LIL",
        homeElo: 1880,
        awayElo: 1580,
        homeAttack: 1.55,
        homeDefense: 0.72,
        awayAttack: 0.95,
        awayDefense: 1.15,
        baseHomeGoals: 1.48,
        baseAwayGoals: 1.12,
        homeOdds: 2.4,
        drawOdds: 3.5,
        awayOdds: 3.1,
        spreadLine: -0.5,
      });
      expect(evVerdict.verdict1x2.status).toBe("SKIP");
      expect(evVerdict.quant.valueEdge?.isPositiveEv).toBe(true);
      expect(evVerdict.quant.valueEdge?.bestSide).toBe("HOME");

      const upcoming: LiveScheduleResponse = {
        date: "2026-12-14",
        updatedAt: "2026-12-14T03:00:00.000Z",
        counts: { total: 1, live: 0, upcoming: 1, finished: 0, picks: 1 },
        matches: [
          {
            id: "espn_ev_only_1",
            leagueCode: "LIGUE_1",
            leagueNameEn: "Ligue 1",
            leagueNameTh: "ลีกเอิง",
            homeName: "PSG",
            homeShort: "PSG",
            homeLogo: null,
            awayName: "Lille",
            awayShort: "LIL",
            awayLogo: null,
            kickoffUtc: new Date(Date.now() + 3_600_000).toISOString(),
            kickoffTimeBkk: "03:00",
            dateBkk: "2026-12-14",
            status: "UPCOMING",
            minuteDisplay: "03:00",
            homeScore: null,
            awayScore: null,
            venue: "Parc des Princes",
            verdict: evVerdict,
          },
        ],
      };

      expect(captureUpcomingPicks(upcoming)).toEqual({ captured: 1, skippedExisting: 0 });

      const finished: LiveScheduleResponse = {
        ...upcoming,
        counts: { total: 1, live: 0, upcoming: 0, finished: 1, picks: 1 },
        matches: [
          {
            ...upcoming.matches[0],
            status: "FINISHED",
            minuteDisplay: "FT",
            homeScore: 2,
            awayScore: 1,
            closingOdds: { homeOdds: 2, drawOdds: 4, awayOdds: 4, spreadLine: null },
          },
        ],
      };

      expect(reconcileLedgerWithSchedule(finished)).toEqual({ settled: 1 });
      const summary = getLedgerSummary();
      expect(summary.settled).toBe(1);
      expect(summary.positiveEvSettled).toBe(1);
      expect(summary.positiveEvRoiPct).toBe(140);
      expect(summary.avgClv1x2Pct).toBe(20);
      expect(summary.recentEntries[0]?.positiveEvPnl).toBe(1.4);
    } finally {
      if (prevLedgerPath === undefined) delete process.env.MEBALL_LEDGER_PATH;
      else process.env.MEBALL_LEDGER_PATH = prevLedgerPath;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("ShadowLedgerCard renders on /picks with 1-click Sync & Reconcile button", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/picks", { waitUntil: "networkidle" });
    await expect(page.getByTestId("shadow-ledger-card")).toBeVisible();
    await expect(page.getByTestId("shadow-ledger-sync-btn")).toBeVisible();
  });

  test("buildDailyHandicapSteps builds Step 3 READY and Step 4/5 ABSTAIN cleanly, and HandicapStepCard renders on /picks", async ({
    page,
  }) => {
    const sampleMatches = [1, 2, 3].map((idx) => ({
      id: `step_test_${idx}`,
      leagueCode: "EPL",
      leagueNameEn: "Premier League",
      leagueNameTh: "พรีเมียร์ลีก",
      homeName: `Home ${idx}`,
      homeShort: `H${idx}`,
      homeLogo: null,
      awayName: `Away ${idx}`,
      awayShort: `A${idx}`,
      awayLogo: null,
      kickoffUtc: `2026-12-15T2${idx}:00:00Z`,
      kickoffTimeBkk: `0${idx}:00`,
      dateBkk: "2026-12-15",
      status: "UPCOMING" as const,
      minuteDisplay: "",
      homeScore: null,
      awayScore: null,
      venue: null,
      verdict: computeSilentVerdict({
        leagueCode: "EPL",
        homeName: `Home ${idx}`,
        homeShort: `H${idx}`,
        awayName: `Away ${idx}`,
        awayShort: `A${idx}`,
        homeElo: 1780,
        awayElo: 1540,
        homeOdds: 1.55,
        drawOdds: 4.1,
        awayOdds: 6.0,
        spreadLine: -0.75,
        spreadHomeOdds: 1.92,
        spreadAwayOdds: 1.98,
      }),
    }));

    const steps = buildDailyHandicapSteps(sampleMatches, "2026-12-15");
    expect(steps.qualifiedCount).toBe(3);
    expect(steps.step3.status).toBe("READY");
    expect(steps.step3.legs).toHaveLength(3);
    expect(steps.step3.combinedMultiplier).toBeGreaterThan(1.0);
    expect(steps.step4.status).toBe("ABSTAIN");
    expect(steps.step5.status).toBe("ABSTAIN");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/picks", { waitUntil: "networkidle" });
    const stepCard = page.getByTestId("handicap-step-card");
    await expect(stepCard).toBeVisible();
    await expect(stepCard.getByRole("tab", { name: /สเต็ป 3/ })).toBeVisible();
    await expect(stepCard.getByRole("tab", { name: /สเต็ป 4/ })).toBeVisible();
    await expect(stepCard.getByRole("tab", { name: /สเต็ป 5/ })).toBeVisible();
  });

  test("parseTheOddsApiEvent extracts Pinnacle spreadLine, spreadHomeOdds, and spreadAwayOdds", () => {
    const parsed = parseTheOddsApiEvent({
      home_team: "Arsenal",
      away_team: "Chelsea",
      bookmakers: [
        {
          key: "pinnacle",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: "Arsenal", price: 1.75 },
                { name: "Draw", price: 3.85 },
                { name: "Chelsea", price: 4.8 },
              ],
            },
            {
              key: "spreads",
              outcomes: [
                { name: "Arsenal", point: -0.75, price: 1.94 },
                { name: "Chelsea", point: 0.75, price: 1.96 },
              ],
            },
          ],
        },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.key).toBe("arsenal::chelsea");
    expect(parsed?.odds.spreadLine).toBe(-0.75);
    expect(parsed?.odds.spreadHomeOdds).toBe(1.94);
    expect(parsed?.odds.spreadAwayOdds).toBe(1.96);
  });

  test("11-league expansion includes E1, N1, P1, UECL and 5-hour odds quota cache prevents duplicate fetches", async () => {
    const codes = new Set(LIVE_LEAGUES.map((l) => l.code));
    expect(LIVE_LEAGUES.length).toBe(18);
    for (const c of [
      "EPL", "E1", "FA_CUP", "EFL_CUP", "LA_LIGA", "COPA_DEL_REY",
      "SERIE_A", "BUNDESLIGA", "LIGUE_1", "N1", "P1",
      "THAI_L1", "J1", "K1", "MLS", "UCL", "UEL", "UECL",
    ]) {
      expect(codes.has(c)).toBe(true);
    }

    expect(ODDS_CACHE_TTL_MS).toBe(5 * 60 * 60 * 1000);
    clearMemoryOddsCache();
    let fetchCount = 0;
    const t0 = 1_700_000_000_000;
    const fetcher = async () => {
      fetchCount += 1;
      return new Map([["arsenal::chelsea", { homeOdds: 1.8, drawOdds: 3.6, awayOdds: 4.5, spreadLine: -0.5 }]]);
    };

    const m1 = await getOrFetchLeagueOddsWithCache("EPL", "2026-12-15", fetcher, t0);
    expect(fetchCount).toBe(1);
    expect(m1.get("arsenal::chelsea")?.homeOdds).toBe(1.8);

    // Within 5h -> cache hit
    const m2 = await getOrFetchLeagueOddsWithCache("EPL", "2026-12-15", fetcher, t0 + 4 * 60 * 60 * 1000);
    expect(fetchCount).toBe(1);
    expect(m2.get("arsenal::chelsea")?.homeOdds).toBe(1.8);

    // Past 5h -> re-fetch
    await getOrFetchLeagueOddsWithCache("EPL", "2026-12-15", fetcher, t0 + ODDS_CACHE_TTL_MS + 1000);
    expect(fetchCount).toBe(2);
  });

  test("Venue-split form & SoT metrics adjust lambdas monotonically and Step 3/4/5 ledger grades 5 AH outcomes", async ({
    page,
    request,
  }) => {
    const base = computeSilentVerdict({
      leagueCode: "EPL",
      homeName: "HomeFC",
      homeShort: "HOM",
      awayName: "AwayFC",
      awayShort: "AWY",
      homeElo: 1600,
      awayElo: 1600,
      homeOdds: 2.1,
      drawOdds: 3.4,
      awayOdds: 3.6,
    });
    const boosted = computeSilentVerdict({
      leagueCode: "EPL",
      homeName: "HomeFC",
      homeShort: "HOM",
      awayName: "AwayFC",
      awayShort: "AWY",
      homeElo: 1600,
      awayElo: 1600,
      homeVenueGdEma: 1.4,
      awayVenueGdEma: -0.6,
      homeSotDiffEma: 2.5,
      awaySotDiffEma: -1.5,
      homeOdds: 2.1,
      drawOdds: 3.4,
      awayOdds: 3.6,
    });
    expect(boosted.quant.lambdaHome!).toBeGreaterThan(base.quant.lambdaHome!);
    expect(boosted.quant.lambdaAway!).toBeLessThan(base.quant.lambdaAway!);

    // Step ledger 5-color AH grading + ticket settlement
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "meball-step-ledger-"));
    const prevStepPath = process.env.MEBALL_STEP_LEDGER_PATH;
    process.env.MEBALL_STEP_LEDGER_PATH = path.join(tmpDir, "step_ledger.jsonl");

    try {
      const sampleLegs = [1, 2, 3].map((i) => ({
        id: `step_m_${i}`,
        leagueCode: "EPL",
        leagueNameEn: "Premier League",
        leagueNameTh: "พรีเมียร์ลีก",
        homeName: `Home ${i}`,
        homeShort: `H${i}`,
        homeLogo: null,
        awayName: `Away ${i}`,
        awayShort: `A${i}`,
        awayLogo: null,
        kickoffUtc: `2026-12-16T${18 + i}:00:00Z`,
        kickoffTimeBkk: `0${i}:00`,
        dateBkk: "2026-12-16",
        status: "UPCOMING" as const,
        minuteDisplay: "",
        homeScore: null,
        awayScore: null,
        venue: null,
        verdict: computeSilentVerdict({
          leagueCode: "EPL",
          homeName: `Home ${i}`,
          homeShort: `H${i}`,
          awayName: `Away ${i}`,
          awayShort: `A${i}`,
          homeElo: 1780,
          awayElo: 1520,
          homeOdds: 1.5,
          drawOdds: 4.2,
          awayOdds: 6.5,
          spreadLine: -0.75,
          spreadHomeOdds: 1.9,
          spreadAwayOdds: 1.95,
        }),
      }));

      const daily = buildDailyHandicapSteps(sampleLegs, "2026-12-16");
      expect(daily.step3.status).toBe("READY");
      expect(captureDailySteps(daily).captured).toBe(4);

      // Verify 5-color leg grading helper directly
      const testLeg = daily.step3.legs[0];
      expect(gradeStepLegOutcome({ ...testLeg, side: "HOME", line: -0.75, odds: 1.9 }, 2, 0).grade).toBe("FULL_WIN");
      expect(gradeStepLegOutcome({ ...testLeg, side: "HOME", line: -0.75, odds: 1.9 }, 1, 0).grade).toBe("HALF_WIN");
      expect(gradeStepLegOutcome({ ...testLeg, side: "HOME", line: -1.0, odds: 1.9 }, 1, 0).grade).toBe("PUSH");
      expect(gradeStepLegOutcome({ ...testLeg, side: "HOME", line: -0.25, odds: 1.9 }, 0, 0).grade).toBe("HALF_LOSS");
      expect(gradeStepLegOutcome({ ...testLeg, side: "HOME", line: -0.75, odds: 1.9 }, 0, 1).grade).toBe("FULL_LOSS");

      const finishedSchedule: LiveScheduleResponse = {
        date: "2026-12-16",
        updatedAt: "2026-12-17T00:00:00Z",
        counts: { total: 3, live: 0, upcoming: 0, finished: 3, picks: 3 },
        matches: sampleLegs.map((m) => ({
          ...m,
          status: "FINISHED",
          minuteDisplay: "FT",
          homeScore: 2,
          awayScore: 0,
        })),
      };
      expect(reconcileStepTicketsWithSchedule(finishedSchedule).settled).toBe(2);
      const stepSummary = getStepLedgerSummary();
      expect(stepSummary.settledTickets).toBe(2);
      expect(stepSummary.byTier["2"].survived).toBe(1);
      expect(stepSummary.byTier["3"].survived).toBe(1);
      expect(stepSummary.byTier["3"].flatRoiPct).toBeGreaterThan(0);
    } finally {
      if (prevStepPath === undefined) delete process.env.MEBALL_STEP_LEDGER_PATH;
      else process.env.MEBALL_STEP_LEDGER_PATH = prevStepPath;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // Verify /picks renders Step Track Record section & /api/cron/sync-ledger responds 200
    await page.goto("/picks", { waitUntil: "networkidle" });
    await expect(page.getByTestId("step-track-record")).toBeVisible();

    const cronRes = await request.get("/api/cron/sync-ledger");
    expect(cronRes.status()).toBe(200);
    const cronJson = await cronRes.json();
    expect(cronJson.ok).toBe(true);
    expect(cronJson.stepSummary).toBeDefined();
  });
});
