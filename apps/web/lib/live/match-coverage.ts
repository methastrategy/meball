import { LIVE_LEAGUES, type LiveMatchItem } from "./schedule";

type Side = "home" | "away";
type Player = { id: string; name: string; number?: string };

export interface MatchCoverage {
  events: { id: string; minute: string; type: string; label: string; team?: string; players: string[] }[];
  stats: { name: string; home: string; away: string }[];
  lineups: Partial<Record<Side, Player[]>>;
}

interface EspnSummary {
  header?: { id?: string };
  keyEvents?: {
    id?: string;
    clock?: { displayValue?: string };
    type?: { text?: string; type?: string };
    team?: { displayName?: string };
    participants?: { athlete?: { displayName?: string } }[];
  }[];
  boxscore?: {
    teams?: { homeAway?: Side; statistics?: { name: string; displayValue?: string }[] }[];
  };
  rosters?: {
    homeAway?: Side;
    roster?: { starter?: boolean; jersey?: string; athlete?: { id?: string; displayName?: string } }[];
  }[];
}

export async function getMatchCoverage(match: LiveMatchItem): Promise<MatchCoverage | null> {
  const league = LIVE_LEAGUES.find(({ code }) => code === match.leagueCode);
  // The live schedule uses numeric IDs for ESPN and prefixes IDs from other providers.
  if (!league || !/^\d+$/.test(match.id) || match.status === "POSTPONED") return null;

  try {
    const response = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/summary?event=${match.id}`,
      { signal: AbortSignal.timeout(4500), next: { revalidate: 30 } }
    );
    if (!response.ok) return null;
    const summary = (await response.json()) as EspnSummary;
    if (String(summary.header?.id) !== match.id) return null;

    const lineups: MatchCoverage["lineups"] = {};
    for (const side of ["home", "away"] as const) {
      const roster = summary.rosters?.find((team) => team.homeAway === side)?.roster ?? [];
      const starters = roster.flatMap(({ starter, jersey, athlete }) =>
        starter === true && athlete?.id && athlete.displayName
          ? [{ id: athlete.id, name: athlete.displayName, number: jersey }]
          : []
      );
      if (starters.length) lineups[side] = starters;
    }

    // Some pre-match summaries include zero-filled boxscores.
    if (match.status === "UPCOMING") return { events: [], stats: [], lineups };

    const events = (summary.keyEvents ?? []).flatMap((event) => {
      const minute = event.clock?.displayValue;
      const label = event.type?.text;
      if (!event.id || !minute || !label) return [];
      return [{
        id: event.id,
        minute,
        type: event.type?.type ?? "",
        label,
        team: event.team?.displayName,
        players: (event.participants ?? []).flatMap(({ athlete }) => athlete?.displayName ? [athlete.displayName] : []),
      }];
    });

    const teamStats = summary.boxscore?.teams ?? [];
    const homeStats = teamStats.find((team) => team.homeAway === "home")?.statistics ?? [];
    const awayStats = teamStats.find((team) => team.homeAway === "away")?.statistics ?? [];
    const stats = homeStats.flatMap(({ name, displayValue: home }) => {
      const away = awayStats.find((stat) => stat.name === name)?.displayValue;
      return typeof home === "string" && home.trim() && typeof away === "string" && away.trim()
        ? [{ name, home, away }]
        : [];
    });

    return { events, stats, lineups };
  } catch {
    return null;
  }
}
