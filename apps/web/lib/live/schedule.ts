import { computeSilentVerdict, type MatchVerdict } from "./verdict";

export type LiveMatchStatus = "LIVE" | "HALFTIME" | "UPCOMING" | "FINISHED" | "POSTPONED";

export interface LiveLeagueConfig {
  slug: string;
  code: string;
  nameEn: string;
  nameTh: string;
}

export const LIVE_LEAGUES: LiveLeagueConfig[] = [
  { slug: "eng.1", code: "EPL", nameEn: "Premier League", nameTh: "พรีเมียร์ลีก" },
  { slug: "esp.1", code: "LA_LIGA", nameEn: "La Liga", nameTh: "ลาลีกา" },
  { slug: "ita.1", code: "SERIE_A", nameEn: "Serie A", nameTh: "เซเรีย อา" },
  { slug: "ger.1", code: "BUNDESLIGA", nameEn: "Bundesliga", nameTh: "บุนเดสลีกา" },
  { slug: "fra.1", code: "LIGUE_1", nameEn: "Ligue 1", nameTh: "ลีกเอิง" },
  { slug: "uefa.champions", code: "UCL", nameEn: "Champions League", nameTh: "แชมเปียนส์ลีก" },
  { slug: "uefa.europa", code: "UEL", nameEn: "Europa League", nameTh: "ยูโรปาลีก" },
];

export interface LiveMatchItem {
  id: string;
  leagueCode: string;
  leagueNameEn: string;
  leagueNameTh: string;
  homeName: string;
  homeShort: string;
  homeLogo: string | null;
  awayName: string;
  awayShort: string;
  awayLogo: string | null;
  kickoffUtc: string;
  kickoffTimeBkk: string;
  dateBkk: string;
  status: LiveMatchStatus;
  minuteDisplay: string;
  homeScore: number | null;
  awayScore: number | null;
  venue: string | null;
  verdict: MatchVerdict;
}

export interface LiveScheduleResponse {
  date: string;
  updatedAt: string;
  counts: {
    total: number;
    live: number;
    upcoming: number;
    finished: number;
    picks: number;
  };
  matches: LiveMatchItem[];
}

export function getBangkokDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function toBangkokDateAndTime(isoUtc: string): { dateBkk: string; timeBkk: string } {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) {
    return { dateBkk: "", timeBkk: "--:--" };
  }
  const dateBkk = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
  const timeBkk = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
  return { dateBkk, timeBkk };
}

function shiftYmdCompact(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + offsetDays * 86_400_000);
  return dt.toISOString().slice(0, 10).replace(/-/g, "");
}

function americanToDecimal(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n) || n === 0) return null;
  if (n > 0) return Number((1 + n / 100).toFixed(4));
  return Number((1 + 100 / Math.abs(n)).toFixed(4));
}

function mapEspnStatus(statusObj: Record<string, unknown> | undefined): {
  status: LiveMatchStatus;
  minuteDisplay: string;
} {
  const type = (statusObj?.type ?? {}) as Record<string, unknown>;
  const state = String(type.state ?? "pre");
  const name = String(type.name ?? "");
  const displayClock = String(statusObj?.displayClock ?? "");
  const shortDetail = String(type.shortDetail ?? "");

  if (name.includes("POSTPONED") || name.includes("CANCELED") || name.includes("CANCELLED")) {
    return { status: "POSTPONED", minuteDisplay: "PPD" };
  }
  if (name.includes("HALFTIME") || shortDetail.toUpperCase() === "HT") {
    return { status: "HALFTIME", minuteDisplay: "HT" };
  }
  if (state === "in") {
    return { status: "LIVE", minuteDisplay: displayClock || "LIVE" };
  }
  if (state === "post" || type.completed === true) {
    return { status: "FINISHED", minuteDisplay: "FT" };
  }
  return { status: "UPCOMING", minuteDisplay: "" };
}

async function fetchLeagueEvents(league: LiveLeagueConfig, dateRangeParam: string): Promise<LiveMatchItem[]> {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${dateRangeParam}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      next: { revalidate: 30 },
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: Array<Record<string, unknown>> };
    const items: LiveMatchItem[] = [];

    for (const ev of data.events ?? []) {
      const id = String(ev.id ?? "");
      const isoUtc = String(ev.date ?? "");
      const { dateBkk, timeBkk } = toBangkokDateAndTime(isoUtc);
      const comps = (ev.competitions as Array<Record<string, unknown>> | undefined) ?? [];
      const comp = comps[0];
      if (!comp) continue;

      const competitors = (comp.competitors as Array<Record<string, unknown>> | undefined) ?? [];
      const home = competitors.find((c) => c.homeAway === "home");
      const away = competitors.find((c) => c.homeAway === "away");
      if (!home || !away) continue;

      const homeTeam = (home.team ?? {}) as Record<string, unknown>;
      const awayTeam = (away.team ?? {}) as Record<string, unknown>;
      const homeName = String(homeTeam.displayName ?? "Home");
      const homeShort = String(homeTeam.shortDisplayName ?? homeName);
      const awayName = String(awayTeam.displayName ?? "Away");
      const awayShort = String(awayTeam.shortDisplayName ?? awayName);

      const { status, minuteDisplay } = mapEspnStatus(ev.status as Record<string, unknown> | undefined);
      const showScore = status === "LIVE" || status === "HALFTIME" || status === "FINISHED";
      const homeScore = showScore && home.score !== undefined ? Number(home.score) : null;
      const awayScore = showScore && away.score !== undefined ? Number(away.score) : null;

      // Optional pre-match odds from ESPN feed (never shown raw to user; used silently for verdict)
      const oddsArr = (comp.odds as Array<Record<string, unknown>> | undefined) ?? [];
      const o0 = oddsArr[0] as Record<string, unknown> | undefined;
      const ml = (o0?.moneyline ?? {}) as Record<string, Record<string, Record<string, unknown>>>;
      const ps = (o0?.pointSpread ?? {}) as Record<string, Record<string, Record<string, unknown>>>;

      const homeOdds = americanToDecimal((ml.home?.open?.odds ?? ml.home?.close?.odds) as string | undefined);
      const drawOdds = americanToDecimal((ml.draw?.open?.odds ?? ml.draw?.close?.odds) as string | undefined);
      const awayOdds = americanToDecimal((ml.away?.open?.odds ?? ml.away?.close?.odds) as string | undefined);
      const rawSpread = (ps.home?.open?.line ?? ps.home?.close?.line) as string | undefined;
      const spreadLine = rawSpread && Number.isFinite(Number(rawSpread)) ? Number(rawSpread) : null;

      const verdict = computeSilentVerdict({
        homeName,
        homeShort,
        awayName,
        awayShort,
        homeOdds,
        drawOdds,
        awayOdds,
        spreadLine,
      });

      const venueObj = (comp.venue ?? {}) as Record<string, unknown>;
      items.push({
        id,
        leagueCode: league.code,
        leagueNameEn: league.nameEn,
        leagueNameTh: league.nameTh,
        homeName,
        homeShort,
        homeLogo: typeof homeTeam.logo === "string" ? homeTeam.logo : null,
        awayName,
        awayShort,
        awayLogo: typeof awayTeam.logo === "string" ? awayTeam.logo : null,
        kickoffUtc: isoUtc,
        kickoffTimeBkk: timeBkk,
        dateBkk,
        status,
        minuteDisplay: minuteDisplay || timeBkk,
        homeScore: Number.isFinite(homeScore) ? homeScore : null,
        awayScore: Number.isFinite(awayScore) ? awayScore : null,
        venue: typeof venueObj.fullName === "string" ? venueObj.fullName : null,
        verdict,
      });
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveScheduleForDate(targetDateBkk?: string): Promise<LiveScheduleResponse> {
  const validDate =
    targetDateBkk && /^\d{4}-\d{2}-\d{2}$/.test(targetDateBkk)
      ? targetDateBkk
      : getBangkokDateString(0);

  // Query [date-1] and [date] as separate single-day requests (ESPN rejects range queries with 400)
  const prevCompact = shiftYmdCompact(validDate, -1);
  const curCompact = shiftYmdCompact(validDate, 0);
  const queries = LIVE_LEAGUES.flatMap((lg) => [
    fetchLeagueEvents(lg, curCompact),
    fetchLeagueEvents(lg, prevCompact),
  ]);
  const settled = await Promise.allSettled(queries);

  const seen = new Set<string>();
  const matches: LiveMatchItem[] = [];
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const m of res.value) {
      if (m.dateBkk !== validDate) continue;
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      matches.push(m);
    }
  }

  matches.sort((a, b) => {
    const rank = (s: LiveMatchStatus) =>
      s === "LIVE" || s === "HALFTIME" ? 0 : s === "UPCOMING" ? 1 : s === "FINISHED" ? 2 : 3;
    const rDiff = rank(a.status) - rank(b.status);
    if (rDiff !== 0) return rDiff;
    return a.kickoffUtc.localeCompare(b.kickoffUtc);
  });

  return {
    date: validDate,
    updatedAt: new Date().toISOString(),
    counts: {
      total: matches.length,
      live: matches.filter((m) => m.status === "LIVE" || m.status === "HALFTIME").length,
      upcoming: matches.filter((m) => m.status === "UPCOMING").length,
      finished: matches.filter((m) => m.status === "FINISHED").length,
      picks: matches.filter((m) => m.verdict.isRecommended).length,
    },
    matches,
  };
}
