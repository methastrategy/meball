import { expect, test } from "@playwright/test";
import {
  getBangkokDateString,
  LIVE_LEAGUES,
  toBangkokFootballDateAndTime,
  type LiveMatchItem,
} from "../lib/live/schedule";
import { buildDailyHandicapSteps } from "../lib/live/stepBuilder";
import { gradeStepLegOutcome } from "../lib/live/stepLedger";
import { computeSilentVerdict } from "../lib/live/verdict";

function makeMatch(
  id: string,
  kickoffUtc: string,
  overrides: Partial<Parameters<typeof computeSilentVerdict>[0]> = {}
): LiveMatchItem {
  const { dateBkk, timeBkk, isNextCalendarDay } = toBangkokFootballDateAndTime(kickoffUtc);
  const homeName = overrides.homeName ?? "Arsenal";
  const homeShort = overrides.homeShort ?? "ARS";
  const awayName = overrides.awayName ?? "Everton";
  const awayShort = overrides.awayShort ?? "EVE";
  const verdict = computeSilentVerdict({
    leagueCode: "EPL",
    homeName,
    homeShort,
    awayName,
    awayShort,
    homeElo: 1850,
    awayElo: 1500,
    ...overrides,
  });

  return {
    id,
    leagueCode: "EPL",
    leagueNameEn: "Premier League",
    leagueNameTh: "พรีเมียร์ลีก",
    homeName,
    homeShort,
    homeLogo: null,
    awayName,
    awayShort,
    awayLogo: null,
    kickoffUtc,
    kickoffTimeBkk: timeBkk,
    dateBkk,
    isNextDayKickoff: isNextCalendarDay,
    status: "UPCOMING",
    minuteDisplay: timeBkk,
    homeScore: null,
    awayScore: null,
    venue: null,
    verdict,
    marketOdds: {
      homeOdds: overrides.homeOdds ?? null,
      drawOdds: overrides.drawOdds ?? null,
      awayOdds: overrides.awayOdds ?? null,
      spreadLine: overrides.spreadLine ?? null,
      spreadHomeOdds: overrides.spreadHomeOdds ?? null,
      spreadAwayOdds: overrides.spreadAwayOdds ?? null,
      totalLine: overrides.over25Odds && overrides.under25Odds ? 2.5 : null,
      over25Odds: overrides.over25Odds ?? null,
      under25Odds: overrides.under25Odds ?? null,
    },
  };
}

test.describe("Thai Football Day (08:00 BKK), Strict Real-Odds Gate, & Mixed Steps", () => {
  test("08:00 BKK cutoff groups 23:00 and 02:00 into the same football day and flips at 08:00", () => {
    // 2026-12-20 23:00 BKK == 2026-12-20T16:00:00Z
    const match2300 = toBangkokFootballDateAndTime("2026-12-20T16:00:00Z");
    expect(match2300).toEqual({
      dateBkk: "2026-12-20",
      timeBkk: "23:00",
      isNextCalendarDay: false,
    });

    // 2026-12-21 02:00 BKK == 2026-12-20T19:00:00Z
    const match0200 = toBangkokFootballDateAndTime("2026-12-20T19:00:00Z");
    expect(match0200).toEqual({
      dateBkk: "2026-12-20",
      timeBkk: "02:00",
      isNextCalendarDay: true,
    });

    // 2026-12-21 07:59 BKK == 2026-12-21T00:59:00Z
    const match0759 = toBangkokFootballDateAndTime("2026-12-21T00:59:00Z");
    expect(match0759).toEqual({
      dateBkk: "2026-12-20",
      timeBkk: "07:59",
      isNextCalendarDay: true,
    });

    // 2026-12-21 08:00 BKK == 2026-12-21T01:00:00Z
    const match0800 = toBangkokFootballDateAndTime("2026-12-21T01:00:00Z");
    expect(match0800).toEqual({
      dateBkk: "2026-12-21",
      timeBkk: "08:00",
      isNextCalendarDay: false,
    });

    // getBangkokDateString respects 08:00 BKK cutoff
    expect(getBangkokDateString(0, Date.parse("2026-12-21T00:59:00Z"))).toBe("2026-12-20");
    expect(getBangkokDateString(0, Date.parse("2026-12-21T01:00:00Z"))).toBe("2026-12-21");
  });

  test("Expanded league list includes cups and Asian/MLS leagues", () => {
    const codes = new Set(LIVE_LEAGUES.map((l) => l.code));
    for (const code of ["FA_CUP", "EFL_CUP", "COPA_DEL_REY", "THAI_L1", "J1", "K1", "MLS"]) {
      expect(codes.has(code)).toBe(true);
    }
  });

  test("Strict real-odds gate blocks phantom handicap lines and fake 1.90 odds", () => {
    const noOddsVerdict = computeSilentVerdict({
      leagueCode: "EPL",
      homeName: "Arsenal",
      homeShort: "ARS",
      awayName: "Burnley",
      awayShort: "BUR",
      homeElo: 1850,
      awayElo: 1500,
    });

    expect(noOddsVerdict.quant.handicapQuant).toBeNull();
    expect(noOddsVerdict.verdictHandicap.status).toBe("SKIP");
    expect(noOddsVerdict.verdictHandicap.labelEn).toBe("Awaiting Odds");
    expect(noOddsVerdict.marketStatus).toBe("AWAITING_ODDS");
    expect(noOddsVerdict.decisionReasons?.some((r) => r.code === "NO_HDP_ODDS")).toBe(true);

    // Match with spreadLine but missing spreadHomeOdds/spreadAwayOdds must also be blocked
    const partialMatch = makeMatch("m_no_spread_odds", "2026-12-20T16:00:00Z", {
      homeOdds: 1.35,
      drawOdds: 5.0,
      awayOdds: 9.0,
      spreadLine: -1.25,
    });
    expect(partialMatch.verdict.quant.handicapQuant).toBeNull();

    const steps = buildDailyHandicapSteps([partialMatch], "2026-12-20");
    expect(steps.qualifiedCount).toBe(0);
    expect(steps.step2.status).toBe("ABSTAIN");
    expect(steps.step3.status).toBe("ABSTAIN");
  });

  test("Step 2/3 and Mixed Market builder selects at most 1 leg per match with real odds", () => {
    const m1 = makeMatch("m1", "2026-12-20T16:00:00Z", {
      homeName: "Man City",
      homeShort: "MCI",
      awayName: "Luton",
      awayShort: "LUT",
      homeOdds: 1.25,
      drawOdds: 6.2,
      awayOdds: 11.0,
      spreadLine: -0.5,
      spreadHomeOdds: 1.85,
      spreadAwayOdds: 2.02,
      over25Odds: 1.55,
      under25Odds: 2.45,
    });
    const m2 = makeMatch("m2", "2026-12-20T19:00:00Z", {
      homeName: "Liverpool",
      homeShort: "LIV",
      awayName: "Wolves",
      awayShort: "WOL",
      homeOdds: 1.32,
      drawOdds: 5.4,
      awayOdds: 9.5,
      spreadLine: -0.25,
      spreadHomeOdds: 1.86,
      spreadAwayOdds: 2.0,
    });
    const m3 = makeMatch("m3", "2026-12-20T20:00:00Z", {
      homeName: "Bayern",
      homeShort: "BAY",
      awayName: "Mainz",
      awayShort: "M05",
      homeOdds: 1.28,
      drawOdds: 5.8,
      awayOdds: 10.0,
      over25Odds: 1.62,
      under25Odds: 2.3,
    });

    const steps = buildDailyHandicapSteps([m1, m2, m3], "2026-12-20");

    // HDP-only has 2 qualified matches (m1, m2) -> Step 2 READY, Step 3 ABSTAIN
    expect(steps.qualifiedCount).toBe(2);
    expect(steps.step2.status).toBe("READY");
    expect(steps.step2.legs).toHaveLength(2);
    expect(steps.step2.legs.every((l) => !l.isEstimatedOdds && l.odds > 1.01)).toBe(true);
    expect(steps.step3.status).toBe("ABSTAIN");

    // Mixed mode contains ONLY HDP or OU legs (zero 1X2 legs) and max 1 leg per match
    expect(steps.mixedSteps.qualifiedCount).toBe(3);
    expect(steps.mixedSteps.step3.status).toBe("READY");
    expect(steps.mixedSteps.step3.legs).toHaveLength(3);
    expect(steps.mixedSteps.step3.legs.every((l) => l.market === "HDP" || l.market === "OU")).toBe(true);
    const legIds = new Set(steps.mixedSteps.step3.legs.map((l) => l.matchId));
    expect(legIds.size).toBe(3);

    // favoriteSide matches real market spreadLine
    expect(m1.verdict.quant.favoriteSide).toBe("HOME");
    expect(m3.verdict.quant.favoriteSide).toBeNull();
    const awayFav = makeMatch("m_away_fav", "2026-12-20T18:00:00Z", {
      homeOdds: 3.4,
      drawOdds: 3.3,
      awayOdds: 2.1,
      spreadLine: 0.5,
      spreadHomeOdds: 1.9,
      spreadAwayOdds: 1.95,
    });
    expect(awayFav.verdict.quant.favoriteSide).toBe("AWAY");
    const evenMatch = makeMatch("m_even", "2026-12-20T18:00:00Z", {
      homeOdds: 2.5,
      drawOdds: 3.1,
      awayOdds: 2.6,
      spreadLine: 0,
      spreadHomeOdds: 1.92,
      spreadAwayOdds: 1.92,
    });
    expect(evenMatch.verdict.quant.favoriteSide).toBe("EVEN");

    // Kelly suggestion is populated for m1 (HDP or OU only)
    expect(m1.verdict.kellySuggestion).not.toBeNull();
    expect(["HDP", "OU"]).toContain(m1.verdict.kellySuggestion!.market);
    expect(m1.verdict.kellySuggestion!.decimalOdds).toBeGreaterThan(1.01);
  });

  test("gradeStepLegOutcome grades HDP, 1X2, and OU legs accurately", () => {
    const baseLeg = {
      matchId: "g1",
      dateBkk: "2026-12-20",
      kickoffTimeBkk: "22:00",
      kickoffUtc: "2026-12-20T15:00:00Z",
      leagueCode: "EPL",
      leagueNameTh: "พรีเมียร์ลีก",
      leagueNameEn: "Premier League",
      homeName: "Arsenal",
      homeShort: "ARS",
      awayName: "Chelsea",
      awayShort: "CHE",
      line: 0,
      pickLabel: "1 ARS",
      odds: 1.85,
      isEstimatedOdds: false,
      isMarketLine: true,
      pFullWinPct: 65,
      pHalfWinPct: 0,
      pPushPct: 0,
      pHalfLossPct: 0,
      pFullLossPct: 35,
      nonLossProbPct: 65,
      effectiveWinProbPct: 65,
      evPct: 5,
      stepScore: 0.7,
    };

    expect(gradeStepLegOutcome({ ...baseLeg, market: "1X2", side: "HOME" }, 2, 1)).toEqual({
      grade: "FULL_WIN",
      legMultiplier: 1.85,
    });
    expect(gradeStepLegOutcome({ ...baseLeg, market: "1X2", side: "HOME" }, 1, 1)).toEqual({
      grade: "FULL_LOSS",
      legMultiplier: 0,
    });
    expect(gradeStepLegOutcome({ ...baseLeg, market: "OU", side: "OVER_2_5", line: 2.5 }, 2, 1)).toEqual({
      grade: "FULL_WIN",
      legMultiplier: 1.85,
    });
    expect(gradeStepLegOutcome({ ...baseLeg, market: "OU", side: "UNDER_2_5", line: 2.5 }, 2, 1)).toEqual({
      grade: "FULL_LOSS",
      legMultiplier: 0,
    });
  });
});
