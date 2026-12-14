import { LIVE_LEAGUES } from "./schedule";

export const MATCH_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const ESPN_NUMERIC_ID_REGEX = /^\d+$/;

export interface MatchDetailEvent {
  minute: string;
  teamSide: "HOME" | "AWAY" | "NEUTRAL";
  type: "GOAL" | "OWN_GOAL" | "PENALTY" | "YELLOW_CARD" | "RED_CARD" | "SUB" | "OTHER";
  label: string;
  player: string;
}

export interface MatchDetailStat {
  key: string;
  label: string;
  homeValue: string;
  awayValue: string;
  homeNumeric: number | null;
  awayNumeric: number | null;
}

export interface MatchDetailPlayer {
  name: string;
  jersey: string;
  position: string;
  starter: boolean;
}

export interface MatchDetailLineup {
  teamName: string;
  formation: string | null;
  starters: MatchDetailPlayer[];
  substitutes: MatchDetailPlayer[];
}

export interface LiveMatchDetailPayload {
  eventId: string;
  leagueCode: string;
  provider: "ESPN" | "UNAVAILABLE";
  unavailableReason?: string;
  status: string;
  venue: string | null;
  attendance: number | null;
  officials: string[];
  events: MatchDetailEvent[];
  statistics: MatchDetailStat[];
  lineups: {
    home: MatchDetailLineup | null;
    away: MatchDetailLineup | null;
  };
  fetchedAt: string;
}

interface EspnCompetitor {
  homeAway?: string;
  team?: { id?: string | number };
}

interface EspnKeyEvent {
  type?: { text?: string };
  text?: string;
  shortText?: string;
  clock?: { displayValue?: string };
  team?: { id?: string | number };
  participants?: Array<{ athlete?: { displayName?: string } }>;
}

interface EspnTeamStat {
  name?: string;
  label?: string;
  displayValue?: string;
}

interface EspnBoxTeam {
  team?: { id?: string | number };
  statistics?: EspnTeamStat[];
}

interface EspnRosterPlayer {
  athlete?: { displayName?: string; shortName?: string };
  jersey?: string | number;
  position?: { abbreviation?: string };
  starter?: boolean;
}

interface EspnRoster {
  homeAway?: string;
  formation?: string;
  team?: { displayName?: string };
  roster?: EspnRosterPlayer[];
}

interface EspnSummaryRaw {
  header?: {
    competitions?: Array<{
      competitors?: EspnCompetitor[];
      status?: { type?: { shortDetail?: string; description?: string } };
    }>;
  };
  gameInfo?: {
    venue?: { fullName?: string };
    attendance?: number;
    officials?: Array<{ displayName?: string }>;
  };
  keyEvents?: EspnKeyEvent[];
  boxscore?: { teams?: EspnBoxTeam[] };
  rosters?: EspnRoster[];
}

export function isValidMatchId(id: string): boolean {
  return Boolean(id) && id.length <= 64 && MATCH_ID_REGEX.test(id);
}

function parseNumeric(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/%/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function classifyEventType(typeText: string): MatchDetailEvent["type"] {
  const low = typeText.toLowerCase();
  if (low.includes("own goal")) return "OWN_GOAL";
  if (low.includes("penalty") && low.includes("goal")) return "PENALTY";
  if (low.includes("goal")) return "GOAL";
  if (low.includes("red card")) return "RED_CARD";
  if (low.includes("yellow card")) return "YELLOW_CARD";
  if (low.includes("substitution")) return "SUB";
  return "OTHER";
}

function getLeagueSlug(leagueCode: string | null): string {
  if (!leagueCode) return "eng.1";
  const found = LIVE_LEAGUES.find((l) => l.code === leagueCode.toUpperCase());
  return found?.slug ?? "eng.1";
}

export function parseEspnSummaryPayload(
  eventId: string,
  safeLeagueCode: string,
  raw: EspnSummaryRaw,
  matchStatus?: string | null,
  fetchedAt = new Date().toISOString()
): LiveMatchDetailPayload {
  const comp = raw?.header?.competitions?.[0];
  const competitors: EspnCompetitor[] = comp?.competitors ?? [];
  const homeComp = competitors.find((c) => c.homeAway === "home");
  const awayComp = competitors.find((c) => c.homeAway === "away");
  const homeTeamId = String(homeComp?.team?.id ?? "");
  const awayTeamId = String(awayComp?.team?.id ?? "");

  const statusDesc =
    comp?.status?.type?.shortDetail ??
    comp?.status?.type?.description ??
    matchStatus ??
    "UNKNOWN";

  const venue = raw?.gameInfo?.venue?.fullName ?? null;
  const attendance =
    typeof raw?.gameInfo?.attendance === "number" ? raw.gameInfo.attendance : null;
  const officials: string[] = Array.isArray(raw?.gameInfo?.officials)
    ? raw.gameInfo.officials
        .map((o) => String(o?.displayName ?? "").trim())
        .filter(Boolean)
    : [];

  // Parse keyEvents (goals, cards, subs)
  const events: MatchDetailEvent[] = [];
  for (const ev of raw?.keyEvents ?? []) {
    const typeText = String(ev?.type?.text ?? ev?.text ?? "");
    const minute = String(ev?.clock?.displayValue ?? "").trim();
    const teamId = String(ev?.team?.id ?? "");
    const teamSide: MatchDetailEvent["teamSide"] =
      teamId && homeTeamId && teamId === homeTeamId
        ? "HOME"
        : teamId && awayTeamId && teamId === awayTeamId
          ? "AWAY"
          : "NEUTRAL";
    const participants = Array.isArray(ev?.participants) ? ev.participants : [];
    const player = String(
      participants[0]?.athlete?.displayName ?? ev?.shortText ?? ev?.text ?? ""
    ).trim();

    events.push({
      minute: minute || "-",
      teamSide,
      type: classifyEventType(typeText),
      label: typeText || "Event",
      player,
    });
  }

  // Parse boxscore team statistics (guard empty teamId so home/away never collide on boxTeams[0])
  const statistics: MatchDetailStat[] = [];
  const boxTeams: EspnBoxTeam[] = raw?.boxscore?.teams ?? [];
  const homeBox =
    (homeTeamId ? boxTeams.find((t) => String(t?.team?.id ?? "") === homeTeamId) : undefined) ??
    boxTeams[0];
  const awayBox =
    (awayTeamId ? boxTeams.find((t) => String(t?.team?.id ?? "") === awayTeamId) : undefined) ??
    boxTeams[1];

  if (homeBox?.statistics && awayBox?.statistics) {
    const awayMap = new Map<string, string>();
    for (const s of awayBox.statistics) {
      if (s?.name) awayMap.set(String(s.name), String(s.displayValue ?? "-"));
    }
    const preferredOrder = [
      "possessionPct",
      "totalShots",
      "shotsOnTarget",
      "wonCorners",
      "foulsCommitted",
      "yellowCards",
      "redCards",
      "offsides",
    ];
    const homeStats = homeBox.statistics;
    const ordered = [
      ...preferredOrder
        .map((key) => homeStats.find((s) => s?.name === key))
        .filter((s): s is EspnTeamStat => Boolean(s)),
      ...homeStats.filter((s) => s?.name && !preferredOrder.includes(String(s.name))).slice(0, 4),
    ];

    const seen = new Set<string>();
    for (const s of ordered) {
      const key = String(s.name ?? "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const hv = String(s.displayValue ?? "-");
      const av = awayMap.get(key) ?? "-";
      statistics.push({
        key,
        label: String(s.label ?? key),
        homeValue: hv,
        awayValue: av,
        homeNumeric: parseNumeric(hv),
        awayNumeric: parseNumeric(av),
      });
    }
  }

  // Parse rosters / lineups
  const rosters: EspnRoster[] = Array.isArray(raw?.rosters) ? raw.rosters : [];
  const parseRoster = (r: EspnRoster | undefined): MatchDetailLineup | null => {
    if (!r) return null;
    const starters: MatchDetailPlayer[] = [];
    const substitutes: MatchDetailPlayer[] = [];
    for (const p of r?.roster ?? []) {
      const playerObj: MatchDetailPlayer = {
        name: String(p?.athlete?.displayName ?? p?.athlete?.shortName ?? "Unknown"),
        jersey: String(p?.jersey ?? ""),
        position: String(p?.position?.abbreviation ?? ""),
        starter: Boolean(p?.starter),
      };
      if (playerObj.starter) starters.push(playerObj);
      else substitutes.push(playerObj);
    }
    return {
      teamName: String(r?.team?.displayName ?? ""),
      formation: r?.formation ? String(r.formation) : null,
      starters,
      substitutes,
    };
  };

  const homeRoster = rosters.find((r) => r?.homeAway === "home") ?? rosters[0];
  const awayRoster = rosters.find((r) => r?.homeAway === "away") ?? rosters[1];

  return {
    eventId,
    leagueCode: safeLeagueCode,
    provider: "ESPN",
    status: statusDesc,
    venue,
    attendance,
    officials,
    events,
    statistics,
    lineups: {
      home: parseRoster(homeRoster),
      away: parseRoster(awayRoster),
    },
    fetchedAt,
  };
}

export async function getLiveMatchDetail(
  eventId: string,
  leagueCode: string | null,
  matchStatus?: string | null
): Promise<LiveMatchDetailPayload> {
  const fetchedAt = new Date().toISOString();
  const safeLeagueCode = (leagueCode || "EPL").toUpperCase();

  if (!ESPN_NUMERIC_ID_REGEX.test(eventId)) {
    return {
      eventId,
      leagueCode: safeLeagueCode,
      provider: "UNAVAILABLE",
      unavailableReason: "NON_ESPN_EVENT_ID",
      status: matchStatus ?? "UNKNOWN",
      venue: null,
      attendance: null,
      officials: [],
      events: [],
      statistics: [],
      lineups: { home: null, away: null },
      fetchedAt,
    };
  }

  const slug = getLeagueSlug(safeLeagueCode);
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${encodeURIComponent(eventId)}`;
  const revalidateSeconds = matchStatus === "FINISHED" ? 3600 : 20;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      next: { revalidate: revalidateSeconds },
    });
    if (!res.ok) {
      return {
        eventId,
        leagueCode: safeLeagueCode,
        provider: "UNAVAILABLE",
        unavailableReason: `UPSTREAM_HTTP_${res.status}`,
        status: matchStatus ?? "UNKNOWN",
        venue: null,
        attendance: null,
        officials: [],
        events: [],
        statistics: [],
        lineups: { home: null, away: null },
        fetchedAt,
      };
    }

    const raw = (await res.json()) as EspnSummaryRaw;
    return parseEspnSummaryPayload(eventId, safeLeagueCode, raw, matchStatus, fetchedAt);
  } catch {
    return {
      eventId,
      leagueCode: safeLeagueCode,
      provider: "UNAVAILABLE",
      unavailableReason: "UPSTREAM_FETCH_ERROR",
      status: matchStatus ?? "UNKNOWN",
      venue: null,
      attendance: null,
      officials: [],
      events: [],
      statistics: [],
      lineups: { home: null, away: null },
      fetchedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
