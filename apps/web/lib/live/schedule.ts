import {
  isEligibleSettledSchedule,
  readSettledScheduleCache,
  writeSettledScheduleCache,
} from "./cache";
import {
  fetchApiFootballMatches,
  fetchFootballDataOrgMatches,
  fetchTheOddsApiMap,
  normMatchTeam,
  type RawProviderMatch,
  type OddsEnrichment,
} from "./providers";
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
  { slug: "eng.2", code: "E1", nameEn: "EFL Championship", nameTh: "แชมเปียนชิพ อังกฤษ" },
  { slug: "eng.fa", code: "FA_CUP", nameEn: "FA Cup", nameTh: "เอฟเอ คัพ" },
  { slug: "eng.league_cup", code: "EFL_CUP", nameEn: "EFL Cup", nameTh: "คาราบาว คัพ" },
  { slug: "esp.1", code: "LA_LIGA", nameEn: "La Liga", nameTh: "ลาลีกา" },
  { slug: "esp.copa_del_rey", code: "COPA_DEL_REY", nameEn: "Copa del Rey", nameTh: "โกปา เดล เรย์" },
  { slug: "ita.1", code: "SERIE_A", nameEn: "Serie A", nameTh: "เซเรีย อา" },
  { slug: "ger.1", code: "BUNDESLIGA", nameEn: "Bundesliga", nameTh: "บุนเดสลีกา" },
  { slug: "fra.1", code: "LIGUE_1", nameEn: "Ligue 1", nameTh: "ลีกเอิง" },
  { slug: "ned.1", code: "N1", nameEn: "Eredivisie", nameTh: "เอเรดิวิซี ฮอลแลนด์" },
  { slug: "por.1", code: "P1", nameEn: "Primeira Liga", nameTh: "ปรีไมรา ลีกา โปรตุเกส" },
  { slug: "tha.1", code: "THAI_L1", nameEn: "Thai League 1", nameTh: "ไทยลีก 1" },
  { slug: "jpn.1", code: "J1", nameEn: "J1 League", nameTh: "เจลีก 1" },
  { slug: "kor.1", code: "K1", nameEn: "K League 1", nameTh: "เคลีก 1" },
  { slug: "usa.1", code: "MLS", nameEn: "MLS", nameTh: "เมเจอร์ลีก ซอคเกอร์" },
  { slug: "uefa.champions", code: "UCL", nameEn: "Champions League", nameTh: "แชมเปียนส์ลีก" },
  { slug: "uefa.europa", code: "UEL", nameEn: "Europa League", nameTh: "ยูโรปาลีก" },
  { slug: "uefa.europa.conf", code: "UECL", nameEn: "Conference League", nameTh: "ยูโรปา คอนเฟอเรนซ์ ลีก" },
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
  isNextDayKickoff?: boolean;
  status: LiveMatchStatus;
  minuteDisplay: string;
  homeScore: number | null;
  awayScore: number | null;
  venue: string | null;
  verdict: MatchVerdict;
  marketOdds?: OddsEnrichment;
  closingOdds?: OddsEnrichment;
  refreshOdds?: OddsEnrichment;
  restDays?: { home: number; away: number };
  steamHomeHdpPct?: number;
  steamHdpPct?: number | null;
  steam1x2Pct?: number | null;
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

export const THAI_FOOTBALL_DAY_CUTOFF_HOUR = 8;

export function getBangkokDateString(offsetDays = 0, nowMs = Date.now()): string {
  const shiftedMs = nowMs - THAI_FOOTBALL_DAY_CUTOFF_HOUR * 3_600_000 + offsetDays * 86_400_000;
  const now = new Date(shiftedMs);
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

export function toBangkokFootballDateAndTime(isoUtc: string): {
  dateBkk: string;
  timeBkk: string;
  isNextCalendarDay: boolean;
} {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) {
    return { dateBkk: "", timeBkk: "--:--", isNextCalendarDay: false };
  }
  const calDateBkk = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(dt);
  const hh = timeParts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = timeParts.find((p) => p.type === "minute")?.value ?? "00";
  const hourNum = Number(hh);
  const isNextCalendarDay = Number.isFinite(hourNum) && hourNum < THAI_FOOTBALL_DAY_CUTOFF_HOUR;
  const dateBkk = isNextCalendarDay ? shiftYmdIso(calDateBkk, -1) : calDateBkk;
  return { dateBkk, timeBkk: `${hh}:${mm}`, isNextCalendarDay };
}

function shiftYmdIso(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + offsetDays * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function shiftYmdCompact(ymd: string, offsetDays: number): string {
  return shiftYmdIso(ymd, offsetDays).replace(/-/g, "");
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

async function fetchEspnLeagueEvents(
  league: LiveLeagueConfig,
  dateCompact: string
): Promise<RawProviderMatch[]> {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${dateCompact}`;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const fetchPromise = fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, 3000);
    });
    const res = await Promise.race([fetchPromise, timeoutPromise]);
    if (!res || !res.ok) return [];
    const data = (await res.json()) as { events?: Array<Record<string, unknown>> };
    const items: RawProviderMatch[] = [];

    for (const ev of data.events ?? []) {
      const id = String(ev.id ?? "");
      const isoUtc = String(ev.date ?? "");
      const { dateBkk, timeBkk, isNextCalendarDay } = toBangkokFootballDateAndTime(isoUtc);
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

      const oddsArr = (comp.odds as Array<Record<string, unknown>> | undefined) ?? [];
      const o0 = oddsArr[0] as Record<string, unknown> | undefined;
      const ml = (o0?.moneyline ?? {}) as Record<string, Record<string, Record<string, unknown>>>;
      const ps = (o0?.pointSpread ?? {}) as Record<string, Record<string, Record<string, unknown>>>;
      const tot = (o0?.total ?? {}) as Record<string, Record<string, Record<string, unknown>>>;

      const homeOdds = americanToDecimal(ml.home?.open?.odds as string | undefined);
      const drawOdds = americanToDecimal(ml.draw?.open?.odds as string | undefined);
      const awayOdds = americanToDecimal(ml.away?.open?.odds as string | undefined);
      const rawSpread = ps.home?.open?.line as string | undefined;
      const spreadLine = rawSpread && Number.isFinite(Number(rawSpread)) ? Number(rawSpread) : null;
      const spreadHomeOdds = americanToDecimal(ps.home?.open?.odds as string | undefined);
      const spreadAwayOdds = americanToDecimal(ps.away?.open?.odds as string | undefined);
      const rawOverUnder = o0?.overUnder;
      const totalLine =
        rawOverUnder !== undefined && rawOverUnder !== null && Number.isFinite(Number(rawOverUnder))
          ? Number(rawOverUnder)
          : null;
      const over25Odds =
        totalLine === 2.5 ? americanToDecimal(tot.over?.open?.odds as string | undefined) : null;
      const under25Odds =
        totalLine === 2.5 ? americanToDecimal(tot.under?.open?.odds as string | undefined) : null;
      const marketSnapshot = (phase: "current" | "close"): OddsEnrichment => {
        const line = ps.home?.[phase]?.line;
        const totLineRaw = tot.over?.[phase]?.line ?? o0?.overUnder;
        const totLine =
          totLineRaw !== undefined && totLineRaw !== null && Number.isFinite(Number(totLineRaw))
            ? Number(totLineRaw)
            : null;
        return {
          homeOdds: americanToDecimal(ml.home?.[phase]?.odds as string | undefined),
          drawOdds: americanToDecimal(ml.draw?.[phase]?.odds as string | undefined),
          awayOdds: americanToDecimal(ml.away?.[phase]?.odds as string | undefined),
          spreadLine: line != null && String(line).trim() && Number.isFinite(Number(line))
            ? Number(line) : null,
          spreadHomeOdds: americanToDecimal(ps.home?.[phase]?.odds as string | undefined),
          spreadAwayOdds: americanToDecimal(ps.away?.[phase]?.odds as string | undefined),
          totalLine: totLine,
          over25Odds: totLine === 2.5 ? americanToDecimal(tot.over?.[phase]?.odds as string | undefined) : null,
          under25Odds: totLine === 2.5 ? americanToDecimal(tot.under?.[phase]?.odds as string | undefined) : null,
        };
      };
      const closingOdds = marketSnapshot("close");
      const currentOdds = marketSnapshot("current");
      const refreshOdds: OddsEnrichment = {
        homeOdds: currentOdds.homeOdds ?? closingOdds.homeOdds,
        drawOdds: currentOdds.drawOdds ?? closingOdds.drawOdds,
        awayOdds: currentOdds.awayOdds ?? closingOdds.awayOdds,
        spreadLine: currentOdds.spreadLine ?? closingOdds.spreadLine,
        spreadHomeOdds: currentOdds.spreadLine !== null ? currentOdds.spreadHomeOdds : closingOdds.spreadHomeOdds,
        spreadAwayOdds: currentOdds.spreadLine !== null ? currentOdds.spreadAwayOdds : closingOdds.spreadAwayOdds,
        totalLine: currentOdds.totalLine ?? closingOdds.totalLine,
        over25Odds: currentOdds.totalLine === 2.5 ? currentOdds.over25Odds : closingOdds.over25Odds,
        under25Odds: currentOdds.totalLine === 2.5 ? currentOdds.under25Odds : closingOdds.under25Odds,
      };
      const diagnosticQuote = status === "FINISHED" ? closingOdds : refreshOdds;
      const steamHdpPct = spreadLine !== null && diagnosticQuote.spreadLine === spreadLine &&
        spreadHomeOdds != null && diagnosticQuote.spreadHomeOdds != null
        ? (1 / diagnosticQuote.spreadHomeOdds - 1 / spreadHomeOdds) * 100
        : undefined;

      const venueObj = (comp.venue ?? {}) as Record<string, unknown>;
      items.push({
        id,
        provider: "ESPN",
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
        dateBkk,
        timeBkk,
        isNextDayKickoff: isNextCalendarDay,
        status,
        minuteDisplay: minuteDisplay || timeBkk,
        homeScore: Number.isFinite(homeScore) ? homeScore : null,
        awayScore: Number.isFinite(awayScore) ? awayScore : null,
        venue: typeof venueObj.fullName === "string" ? venueObj.fullName : null,
        homeOdds,
        drawOdds,
        awayOdds,
        spreadLine,
        spreadHomeOdds,
        spreadAwayOdds,
        totalLine,
        over25Odds,
        under25Odds,
        closingOdds,
        refreshOdds,
        steamHdpPct,
      });
    }
    return items;
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface LiveScheduleOptions {
  forceRefresh?: boolean;
}

const HOT_TTL_MS = 90_000;
const STALE_TTL_MS = 10 * 60_000;
const hotScheduleCache = new Map<
  string,
  { expiresAt: number; staleUntil: number; payload: LiveScheduleResponse }
>();
const inFlightSchedules = new Map<string, Promise<LiveScheduleResponse>>();

export async function getLiveScheduleForDate(
  targetDateBkk?: string,
  options?: LiveScheduleOptions
): Promise<LiveScheduleResponse> {
  const validDate =
    targetDateBkk && /^\d{4}-\d{2}-\d{2}$/.test(targetDateBkk)
      ? targetDateBkk
      : getBangkokDateString(0);

  const todayBkk = getBangkokDateString(0);
  const isPastDate = validDate < todayBkk;
  const nowMs = Date.now();

  if (!options?.forceRefresh) {
    if (isPastDate) {
      const cached = readSettledScheduleCache(validDate);
      if (cached) {
        return cached;
      }
    } else {
      const hot = hotScheduleCache.get(validDate);
      if (hot && hot.expiresAt > nowMs) {
        return hot.payload;
      }
      if (hot && hot.staleUntil > nowMs) {
        if (!inFlightSchedules.has(validDate)) {
          const bg = fetchLiveScheduleInternal(validDate, todayBkk, isPastDate).finally(() => {
            inFlightSchedules.delete(validDate);
          });
          inFlightSchedules.set(validDate, bg);
          void bg.catch(() => undefined);
        }
        return hot.payload;
      }
    }
    const pending = inFlightSchedules.get(validDate);
    if (pending) {
      return pending;
    }
  }

  const work = fetchLiveScheduleInternal(validDate, todayBkk, isPastDate).finally(() => {
    inFlightSchedules.delete(validDate);
  });
  if (!options?.forceRefresh) {
    inFlightSchedules.set(validDate, work);
  }
  return work;
}

export function deriveRestDays(
  match: Pick<LiveMatchItem, "homeName" | "awayName" | "kickoffUtc" | "dateBkk">,
  history: LiveScheduleResponse[],
): LiveMatchItem["restDays"] {
  const matchKo = Date.parse(match.kickoffUtc);
  const cutoff = Number.isFinite(matchKo) ? Math.min(Date.now(), matchKo) : Date.now();
  const latest = new Map<string, { kickoffUtc: string; dateBkk: string }>();
  for (const schedule of history) {
    if (!(Date.parse(schedule.updatedAt) <= cutoff)) continue;
    for (const prior of schedule.matches) {
      const priorKo = Date.parse(prior.kickoffUtc);
      if (prior.status !== "FINISHED" || prior.dateBkk >= match.dateBkk ||
          !(priorKo < cutoff)) continue;
      for (const name of [prior.homeName, prior.awayName]) {
        const team = normMatchTeam(name);
        const prev = latest.get(team);
        if (!prev || priorKo > Date.parse(prev.kickoffUtc)) {
          latest.set(team, { kickoffUtc: prior.kickoffUtc, dateBkk: prior.dateBkk });
        }
      }
    }
  }
  const home = latest.get(normMatchTeam(match.homeName));
  const away = latest.get(normMatchTeam(match.awayName));
  if (!home || !away) return undefined;
  const days = (prior: { kickoffUtc: string; dateBkk: string }) => {
    const priorKo = Date.parse(prior.kickoffUtc);
    const diffDays = Number.isFinite(matchKo) && Number.isFinite(priorKo)
      ? Math.round((matchKo - priorKo) / 86_400_000)
      : Math.round((Date.parse(match.dateBkk) - Date.parse(prior.dateBkk)) / 86_400_000);
    return Math.max(2, Math.min(14, diffDays));
  };
  return { home: days(home), away: days(away) };
}

async function fetchLiveScheduleInternal(
  validDate: string,
  todayBkk: string,
  isPastDate: boolean
): Promise<LiveScheduleResponse> {

  const prevCompact = shiftYmdCompact(validDate, -1);
  const curCompact = shiftYmdCompact(validDate, 0);
  const prevIso = shiftYmdIso(validDate, -1);
  const nextIso = shiftYmdIso(validDate, 1);

  // Fetch ESPN (always free) + optional Football-Data.org & API-Football in parallel
  const espnQueries = LIVE_LEAGUES.flatMap((lg) => [
    fetchEspnLeagueEvents(lg, curCompact),
    fetchEspnLeagueEvents(lg, prevCompact),
  ]);

  const [espnSettled, fdMatches, afTodayMatches, afNextMatches] = await Promise.all([
    Promise.allSettled(espnQueries),
    fetchFootballDataOrgMatches(prevIso, nextIso),
    fetchApiFootballMatches(validDate),
    fetchApiFootballMatches(nextIso),
  ]);
  const afMatches = [...afTodayMatches, ...afNextMatches];

  const mergedByKey = new Map<string, RawProviderMatch>();
  const ingestRaw = (rawList: RawProviderMatch[]) => {
    for (const m of rawList) {
      if (m.dateBkk !== validDate) continue;
      const key = `${m.dateBkk}::${normMatchTeam(m.homeName)}::${normMatchTeam(m.awayName)}`;
      const existing = mergedByKey.get(key);
      if (!existing) {
        mergedByKey.set(key, m);
      } else {
        // Enrich missing fields from secondary provider without overwriting live ESPN odds/status
        if (!existing.homeLogo && m.homeLogo) existing.homeLogo = m.homeLogo;
        if (!existing.awayLogo && m.awayLogo) existing.awayLogo = m.awayLogo;
        if (!existing.venue && m.venue) existing.venue = m.venue;
        if (existing.homeScore === null && m.homeScore !== null) existing.homeScore = m.homeScore;
        if (existing.awayScore === null && m.awayScore !== null) existing.awayScore = m.awayScore;
        if (existing.homeOdds === null && m.homeOdds !== null) existing.homeOdds = m.homeOdds;
        if (existing.drawOdds === null && m.drawOdds !== null) existing.drawOdds = m.drawOdds;
        if (existing.awayOdds === null && m.awayOdds !== null) existing.awayOdds = m.awayOdds;
        if (existing.spreadLine === null && m.spreadLine !== null) existing.spreadLine = m.spreadLine;
        if (!existing.spreadHomeOdds && m.spreadHomeOdds) existing.spreadHomeOdds = m.spreadHomeOdds;
        if (!existing.spreadAwayOdds && m.spreadAwayOdds) existing.spreadAwayOdds = m.spreadAwayOdds;
        if (existing.totalLine === undefined || existing.totalLine === null) existing.totalLine = m.totalLine;
        if (!existing.over25Odds && m.over25Odds) existing.over25Odds = m.over25Odds;
        if (!existing.under25Odds && m.under25Odds) existing.under25Odds = m.under25Odds;
      }
    }
  };

  for (const res of espnSettled) {
    if (res.status === "fulfilled") ingestRaw(res.value);
  }
  ingestRaw(fdMatches);
  ingestRaw(afMatches);

  const rawMatches = Array.from(mergedByKey.values());
  const upcomingLeagues = Array.from(
    new Set(rawMatches.filter((m) => m.status === "UPCOMING").map((m) => m.leagueCode))
  );
  const oddsApiMap = isPastDate
    ? new Map<string, never>()
    : await fetchTheOddsApiMap(upcomingLeagues, validDate);

  const recentResults = Array.from({ length: 14 }, (_, i) =>
    readSettledScheduleCache(shiftYmdIso(validDate, -i - 1))
  ).filter((schedule): schedule is LiveScheduleResponse => schedule !== null);

  const matches: LiveMatchItem[] = rawMatches.map((m) => {
    const oddsMatch = oddsApiMap.get(`${normMatchTeam(m.homeName)}::${normMatchTeam(m.awayName)}`);
    const homeOdds = oddsMatch?.homeOdds ?? m.homeOdds;
    const drawOdds = oddsMatch?.drawOdds ?? m.drawOdds;
    const awayOdds = oddsMatch?.awayOdds ?? m.awayOdds;
    const spreadLine = oddsMatch?.spreadLine ?? m.spreadLine;
    const sameSpread = spreadLine === m.spreadLine;
    const spreadHomeOdds = oddsMatch?.spreadHomeOdds ?? (sameSpread ? m.spreadHomeOdds ?? null : null);
    const spreadAwayOdds = oddsMatch?.spreadAwayOdds ?? (sameSpread ? m.spreadAwayOdds ?? null : null);
    const totalLine = oddsMatch?.totalLine ?? m.totalLine ?? null;
    const over25Odds =
      oddsMatch?.totalLine === 2.5
        ? oddsMatch.over25Odds ?? null
        : totalLine === 2.5
          ? m.over25Odds ?? null
          : null;
    const under25Odds =
      oddsMatch?.totalLine === 2.5
        ? oddsMatch.under25Odds ?? null
        : totalLine === 2.5
          ? m.under25Odds ?? null
          : null;

    const marketOdds = {
      homeOdds,
      drawOdds,
      awayOdds,
      spreadLine,
      spreadHomeOdds,
      spreadAwayOdds,
      totalLine,
      over25Odds,
      under25Odds,
    };
    // The odds cache can hold the same bookmaker snapshot for several hours.
    // Use a quoted provider timestamp before treating it as a new observation.
    const refreshOdds = m.refreshOdds ?? marketOdds;
    const currentQuote = {
      ...refreshOdds,
      ...(oddsMatch?.observed1x2At && {
        homeOdds: oddsMatch.homeOdds,
        drawOdds: oddsMatch.drawOdds,
        awayOdds: oddsMatch.awayOdds,
        observed1x2At: oddsMatch.observed1x2At,
      }),
      ...(oddsMatch?.observedHdpAt && oddsMatch.spreadLine !== null && {
        spreadLine: oddsMatch.spreadLine,
        spreadHomeOdds: oddsMatch.spreadHomeOdds,
        spreadAwayOdds: oddsMatch.spreadAwayOdds,
        observedHdpAt: oddsMatch.observedHdpAt,
      }),
      ...(oddsMatch?.observedOuAt && oddsMatch.totalLine === 2.5 && {
        totalLine: oddsMatch.totalLine,
        over25Odds: oddsMatch.over25Odds,
        under25Odds: oddsMatch.under25Odds,
        observedOuAt: oddsMatch.observedOuAt,
      }),
    };
    const restDays = deriveRestDays(m, recentResults);
    const verdict = computeSilentVerdict({
      homeName: m.homeName,
      homeShort: m.homeShort,
      awayName: m.awayName,
      awayShort: m.awayShort,
      leagueCode: m.leagueCode,
      ...marketOdds,
      restDays,
      steamHomeHdpPct: m.steamHdpPct,
      asOfUtc: new Date(Math.min(Date.now(), Date.parse(m.kickoffUtc))).toISOString(),
    });

    return {
      id: m.id,
      leagueCode: m.leagueCode,
      leagueNameEn: m.leagueNameEn,
      leagueNameTh: m.leagueNameTh,
      homeName: m.homeName,
      homeShort: m.homeShort,
      homeLogo: m.homeLogo,
      awayName: m.awayName,
      awayShort: m.awayShort,
      awayLogo: m.awayLogo,
      kickoffUtc: m.kickoffUtc,
      kickoffTimeBkk: m.timeBkk,
      dateBkk: m.dateBkk,
      isNextDayKickoff: m.isNextDayKickoff,
      status: m.status,
      minuteDisplay: m.minuteDisplay,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      venue: m.venue,
      verdict,
      marketOdds,
      closingOdds: m.status === "FINISHED" ? m.closingOdds : undefined,
      refreshOdds: m.status === "UPCOMING" ? currentQuote : undefined,
      restDays,
      steamHomeHdpPct: m.steamHdpPct,
    };
  });

  matches.sort((a, b) => {
    const rank = (s: LiveMatchStatus) =>
      s === "LIVE" || s === "HALFTIME" ? 0 : s === "UPCOMING" ? 1 : s === "FINISHED" ? 2 : 3;
    const rDiff = rank(a.status) - rank(b.status);
    if (rDiff !== 0) return rDiff;
    return a.kickoffUtc.localeCompare(b.kickoffUtc);
  });

  const response: LiveScheduleResponse = {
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

  if (isEligibleSettledSchedule(validDate, todayBkk, response)) {
    writeSettledScheduleCache(validDate, response);
  } else {
    hotScheduleCache.set(validDate, {
      expiresAt: Date.now() + HOT_TTL_MS,
      staleUntil: Date.now() + STALE_TTL_MS,
      payload: response,
    });
  }

  return response;
}
