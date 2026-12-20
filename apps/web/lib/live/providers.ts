import { getOrFetchLeagueOddsWithCache } from "./oddsCache";
import type { LiveMatchStatus } from "./schedule";

export interface RawProviderMatch {
  id: string;
  provider: "ESPN" | "Football-Data.org" | "API-Football";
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
  dateBkk: string;
  timeBkk: string;
  isNextDayKickoff?: boolean;
  status: LiveMatchStatus;
  minuteDisplay: string;
  homeScore: number | null;
  awayScore: number | null;
  venue: string | null;
  homeOdds: number | null;
  drawOdds: number | null;
  awayOdds: number | null;
  spreadLine: number | null;
  spreadHomeOdds?: number | null;
  spreadAwayOdds?: number | null;
  totalLine?: number | null;
  over25Odds?: number | null;
  under25Odds?: number | null;
  closingOdds?: OddsEnrichment;
  refreshOdds?: OddsEnrichment;
  steamHdpPct?: number;
}

export interface OddsEnrichment {
  homeOdds: number | null;
  drawOdds: number | null;
  awayOdds: number | null;
  spreadLine: number | null;
  spreadHomeOdds?: number | null;
  spreadAwayOdds?: number | null;
  totalLine?: number | null;
  over25Odds?: number | null;
  under25Odds?: number | null;
  observed1x2At?: string;
  observedHdpAt?: string;
  observedOuAt?: string;
}

export function normMatchTeam(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bfc\b|\bcf\b|\bsc\b|\bac\b|\bas\b|\baf\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function shiftYmdIsoLocal(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + offsetDays * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function toBkkParts(isoUtc: string): {
  dateBkk: string;
  timeBkk: string;
  isNextDayKickoff: boolean;
} {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) {
    return { dateBkk: "", timeBkk: "--:--", isNextDayKickoff: false };
  }
  const calDateBkk = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(dt);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  const hourNum = Number(hh);
  const isNextDayKickoff = Number.isFinite(hourNum) && hourNum < 8;
  const dateBkk = isNextDayKickoff ? shiftYmdIsoLocal(calDateBkk, -1) : calDateBkk;
  return { dateBkk, timeBkk: `${hh}:${mm}`, isNextDayKickoff };
}

const FD_COMP_MAP: Record<string, { code: string; en: string; th: string }> = {
  PL: { code: "EPL", en: "Premier League", th: "พรีเมียร์ลีก" },
  ELC: { code: "E1", en: "EFL Championship", th: "แชมเปียนชิพ อังกฤษ" },
  PD: { code: "LA_LIGA", en: "La Liga", th: "ลาลีกา" },
  SA: { code: "SERIE_A", en: "Serie A", th: "เซเรีย อา" },
  BL1: { code: "BUNDESLIGA", en: "Bundesliga", th: "บุนเดสลีกา" },
  FL1: { code: "LIGUE_1", en: "Ligue 1", th: "ลีกเอิง" },
  DED: { code: "N1", en: "Eredivisie", th: "เอเรดิวิซี ฮอลแลนด์" },
  PPL: { code: "P1", en: "Primeira Liga", th: "ปรีไมรา ลีกา โปรตุเกส" },
  CL: { code: "UCL", en: "Champions League", th: "แชมเปียนส์ลีก" },
};

export async function fetchFootballDataOrgMatches(
  dateFrom: string,
  dateTo: string
): Promise<RawProviderMatch[]> {
  const apiKey = process.env.FOOTBALL_DATA_API_KEY?.trim();
  if (!apiKey) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://api.football-data.org/v4/matches?dateFrom=${dateFrom}&dateTo=${dateTo}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "X-Auth-Token": apiKey, Accept: "application/json" },
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { matches?: Array<Record<string, unknown>> };
    const out: RawProviderMatch[] = [];

    for (const m of data.matches ?? []) {
      const comp = (m.competition ?? {}) as Record<string, unknown>;
      const mapped = FD_COMP_MAP[String(comp.code ?? "")];
      if (!mapped) continue;

      const isoUtc = String(m.utcDate ?? "");
      const { dateBkk, timeBkk, isNextDayKickoff } = toBkkParts(isoUtc);
      const home = (m.homeTeam ?? {}) as Record<string, unknown>;
      const away = (m.awayTeam ?? {}) as Record<string, unknown>;
      const score = (m.score ?? {}) as Record<string, Record<string, unknown>>;
      const ft = score.fullTime ?? {};
      const stRaw = String(m.status ?? "SCHEDULED");

      let status: LiveMatchStatus = "UPCOMING";
      let minuteDisplay = timeBkk;
      if (stRaw === "IN_PLAY" || stRaw === "LIVE") {
        status = "LIVE";
        minuteDisplay = m.minute ? `${m.minute}'` : "LIVE";
      } else if (stRaw === "PAUSED") {
        status = "HALFTIME";
        minuteDisplay = "HT";
      } else if (stRaw === "FINISHED") {
        status = "FINISHED";
        minuteDisplay = "FT";
      } else if (stRaw === "POSTPONED" || stRaw === "CANCELLED") {
        status = "POSTPONED";
        minuteDisplay = "PPD";
      }

      const showScore = status === "LIVE" || status === "HALFTIME" || status === "FINISHED";
      out.push({
        id: `fd_${m.id}`,
        provider: "Football-Data.org",
        leagueCode: mapped.code,
        leagueNameEn: mapped.en,
        leagueNameTh: mapped.th,
        homeName: String(home.name ?? "Home"),
        homeShort: String(home.shortName ?? home.name ?? "Home"),
        homeLogo: typeof home.crest === "string" ? home.crest : null,
        awayName: String(away.name ?? "Away"),
        awayShort: String(away.shortName ?? away.name ?? "Away"),
        awayLogo: typeof away.crest === "string" ? away.crest : null,
        kickoffUtc: isoUtc,
        dateBkk,
        timeBkk,
        isNextDayKickoff,
        status,
        minuteDisplay,
        homeScore: showScore && typeof ft.home === "number" ? ft.home : null,
        awayScore: showScore && typeof ft.away === "number" ? ft.away : null,
        venue: null,
        homeOdds: null,
        drawOdds: null,
        awayOdds: null,
        spreadLine: null,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const API_FOOTBALL_LEAGUE_MAP: Record<number, { code: string; en: string; th: string }> = {
  39: { code: "EPL", en: "Premier League", th: "พรีเมียร์ลีก" },
  40: { code: "E1", en: "EFL Championship", th: "แชมเปียนชิพ อังกฤษ" },
  45: { code: "FA_CUP", en: "FA Cup", th: "เอฟเอ คัพ" },
  48: { code: "EFL_CUP", en: "EFL Cup", th: "คาราบาว คัพ" },
  140: { code: "LA_LIGA", en: "La Liga", th: "ลาลีกา" },
  143: { code: "COPA_DEL_REY", en: "Copa del Rey", th: "โกปา เดล เรย์" },
  135: { code: "SERIE_A", en: "Serie A", th: "เซเรีย อา" },
  78: { code: "BUNDESLIGA", en: "Bundesliga", th: "บุนเดสลีกา" },
  61: { code: "LIGUE_1", en: "Ligue 1", th: "ลีกเอิง" },
  88: { code: "N1", en: "Eredivisie", th: "เอเรดิวิซี ฮอลแลนด์" },
  94: { code: "P1", en: "Primeira Liga", th: "ปรีไมรา ลีกา โปรตุเกส" },
  296: { code: "THAI_L1", en: "Thai League 1", th: "ไทยลีก 1" },
  98: { code: "J1", en: "J1 League", th: "เจลีก 1" },
  292: { code: "K1", en: "K League 1", th: "เคลีก 1" },
  253: { code: "MLS", en: "MLS", th: "เมเจอร์ลีก ซอคเกอร์" },
  2: { code: "UCL", en: "Champions League", th: "แชมเปียนส์ลีก" },
  3: { code: "UEL", en: "Europa League", th: "ยูโรปาลีก" },
  848: { code: "UECL", en: "Conference League", th: "ยูโรปา คอนเฟอเรนซ์ ลีก" },
};

export async function fetchApiFootballMatches(targetDateBkk: string): Promise<RawProviderMatch[]> {
  const apiKey = process.env.API_FOOTBALL_KEY?.trim();
  if (!apiKey) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://v3.football.api-sports.io/fixtures?date=${targetDateBkk}&timezone=Asia/Bangkok`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "x-apisports-key": apiKey, Accept: "application/json" },
      next: { revalidate: 300 }, // 5m cache to protect 100 req/day free quota
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { response?: Array<Record<string, unknown>> };
    const out: RawProviderMatch[] = [];

    for (const item of data.response ?? []) {
      const lg = (item.league ?? {}) as Record<string, unknown>;
      const mapped = API_FOOTBALL_LEAGUE_MAP[Number(lg.id)];
      if (!mapped) continue;

      const fx = (item.fixture ?? {}) as Record<string, unknown>;
      const teams = (item.teams ?? {}) as Record<string, Record<string, unknown>>;
      const goals = (item.goals ?? {}) as Record<string, unknown>;
      const st = (fx.status ?? {}) as Record<string, unknown>;
      const shortCode = String(st.short ?? "NS");
      const isoUtc = String(fx.date ?? "");
      const { dateBkk, timeBkk, isNextDayKickoff } = toBkkParts(isoUtc);

      let status: LiveMatchStatus = "UPCOMING";
      let minuteDisplay = timeBkk;
      if (["1H", "2H", "ET", "BT", "P", "LIVE"].includes(shortCode)) {
        status = "LIVE";
        minuteDisplay = st.elapsed ? `${st.elapsed}'` : "LIVE";
      } else if (shortCode === "HT") {
        status = "HALFTIME";
        minuteDisplay = "HT";
      } else if (["FT", "AET", "PEN"].includes(shortCode)) {
        status = "FINISHED";
        minuteDisplay = "FT";
      } else if (["PST", "CANC", "ABD", "AWD", "WO"].includes(shortCode)) {
        status = "POSTPONED";
        minuteDisplay = "PPD";
      }

      const showScore = status === "LIVE" || status === "HALFTIME" || status === "FINISHED";
      const venue = (fx.venue ?? {}) as Record<string, unknown>;
      out.push({
        id: `af_${fx.id}`,
        provider: "API-Football",
        leagueCode: mapped.code,
        leagueNameEn: mapped.en,
        leagueNameTh: mapped.th,
        homeName: String(teams.home?.name ?? "Home"),
        homeShort: String(teams.home?.name ?? "Home"),
        homeLogo: typeof teams.home?.logo === "string" ? teams.home.logo : null,
        awayName: String(teams.away?.name ?? "Away"),
        awayShort: String(teams.away?.name ?? "Away"),
        awayLogo: typeof teams.away?.logo === "string" ? teams.away.logo : null,
        kickoffUtc: isoUtc,
        dateBkk,
        timeBkk,
        isNextDayKickoff,
        status,
        minuteDisplay,
        homeScore: showScore && typeof goals.home === "number" ? goals.home : null,
        awayScore: showScore && typeof goals.away === "number" ? goals.away : null,
        venue: typeof venue.name === "string" ? venue.name : null,
        homeOdds: null,
        drawOdds: null,
        awayOdds: null,
        spreadLine: null,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const ODDS_API_SPORT_MAP: Record<string, string> = {
  EPL: "soccer_epl",
  E1: "soccer_efl_champ",
  FA_CUP: "soccer_fa_cup",
  EFL_CUP: "soccer_england_efl_cup",
  LA_LIGA: "soccer_spain_la_liga",
  SERIE_A: "soccer_italy_serie_a",
  BUNDESLIGA: "soccer_germany_bundesliga",
  LIGUE_1: "soccer_france_ligue_one",
  N1: "soccer_netherlands_eredivisie",
  P1: "soccer_portugal_primeira_liga",
  J1: "soccer_japan_j_league",
  K1: "soccer_korea_kleague1",
  MLS: "soccer_usa_mls",
  UCL: "soccer_uefa_champs_league",
  UEL: "soccer_uefa_europa_league",
  UECL: "soccer_uefa_europa_conference_league",
};

export function parseTheOddsApiEvent(
  ev: Record<string, unknown>
): { key: string; odds: OddsEnrichment } | null {
  const home = String(ev.home_team ?? "");
  const away = String(ev.away_team ?? "");
  if (!home || !away) return null;
  const bms = (ev.bookmakers as Array<Record<string, unknown>> | undefined) ?? [];
  const bm = bms.find((b) => b.key === "pinnacle") ?? bms[0];
  if (!bm) return null;

  let homeOdds: number | null = null;
  let drawOdds: number | null = null;
  let awayOdds: number | null = null;
  let spreadLine: number | null = null;
  let spreadHomeOdds: number | null = null;
  let spreadAwayOdds: number | null = null;
  let totalLine: number | null = null;
  let over25Odds: number | null = null;
  let under25Odds: number | null = null;

  let observed1x2At: string | undefined;
  let observedHdpAt: string | undefined;
  let observedOuAt: string | undefined;
  const mkts = (bm.markets as Array<Record<string, unknown>> | undefined) ?? [];
  for (const mk of mkts) {
    const observedAt = String(mk.last_update ?? bm.last_update ?? "");
    const observed = Number.isFinite(Date.parse(observedAt)) ? observedAt : undefined;
    const outcomes = (mk.outcomes as Array<Record<string, unknown>> | undefined) ?? [];
    if (mk.key === "h2h") {
      observed1x2At = observed;
      for (const oc of outcomes) {
        const nm = String(oc.name ?? "");
        const pr = Number(oc.price);
        if (!Number.isFinite(pr) || pr <= 1.0) continue;
        if (nm === home) homeOdds = pr;
        else if (nm === away) awayOdds = pr;
        else if (nm.toLowerCase() === "draw") drawOdds = pr;
      }
    } else if (mk.key === "spreads") {
      observedHdpAt = observed;
      const hOut = outcomes.find((oc) => String(oc.name ?? "") === home);
      const aOut = outcomes.find((oc) => String(oc.name ?? "") === away);
      if (hOut && typeof hOut.point === "number") {
        spreadLine = hOut.point;
      }
      const hPr = Number(hOut?.price);
      const aPr = Number(aOut?.price);
      if (Number.isFinite(hPr) && hPr > 1.0) spreadHomeOdds = hPr;
      if (Number.isFinite(aPr) && aPr > 1.0) spreadAwayOdds = aPr;
    } else if (mk.key === "totals") {
      const overOut = outcomes.find(
        (oc) => String(oc.name ?? "").toLowerCase() === "over" && oc.point === 2.5
      );
      const underOut = outcomes.find(
        (oc) => String(oc.name ?? "").toLowerCase() === "under" && oc.point === 2.5
      );
      if (overOut && underOut) {
        const oPr = Number(overOut.price);
        const uPr = Number(underOut.price);
        if (Number.isFinite(oPr) && oPr > 1.0 && Number.isFinite(uPr) && uPr > 1.0) {
          totalLine = 2.5;
          over25Odds = oPr;
          under25Odds = uPr;
          observedOuAt = observed;
        }
      }
    }
  }

  if (!homeOdds && spreadLine === null && totalLine === null) return null;
  return {
    key: `${normMatchTeam(home)}::${normMatchTeam(away)}`,
    odds: {
      homeOdds,
      drawOdds,
      awayOdds,
      spreadLine,
      spreadHomeOdds,
      spreadAwayOdds,
      totalLine,
      over25Odds,
      under25Odds,
      observed1x2At,
      observedHdpAt,
      observedOuAt,
    },
  };
}

export async function fetchTheOddsApiMap(
  activeLeagueCodes: string[],
  dateBkk: string = new Date().toISOString().slice(0, 10)
): Promise<Map<string, OddsEnrichment>> {
  const out = new Map<string, OddsEnrichment>();
  const apiKey = process.env.ODDS_API_KEY?.trim();
  if (!apiKey || activeLeagueCodes.length === 0) return out;

  const uniqueCodes = Array.from(new Set(activeLeagueCodes)).filter((c) =>
    Boolean(ODDS_API_SPORT_MAP[c])
  );

  await Promise.allSettled(
    uniqueCodes.map(async (leagueCode) => {
      const sport = ODDS_API_SPORT_MAP[leagueCode];
      const leagueOdds = await getOrFetchLeagueOddsWithCache(
        leagueCode,
        dateBkk,
        async () => {
          const leagueMap = new Map<string, OddsEnrichment>();
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          try {
            const url = `https://api.the-odds-api.com/v4/sports/${sport}/odds?apiKey=${encodeURIComponent(
              apiKey
            )}&regions=eu&markets=h2h,spreads,totals&oddsFormat=decimal`;
            const res = await fetch(url, {
              signal: controller.signal,
              next: { revalidate: 1800 },
            });
            if (!res.ok) return leagueMap;
            const events = (await res.json()) as Array<Record<string, unknown>>;
            for (const ev of events) {
              const parsed = parseTheOddsApiEvent(ev);
              if (parsed) {
                leagueMap.set(parsed.key, parsed.odds);
              }
            }
          } catch {
            // Silent fallback to ESPN odds
          } finally {
            clearTimeout(timer);
          }
          return leagueMap;
        }
      );

      leagueOdds.forEach((val, key) => {
        out.set(key, val);
      });
    })
  );

  return out;
}
