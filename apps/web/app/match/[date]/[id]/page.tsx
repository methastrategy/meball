import { MatchDetailsApp } from "@/components/live/MatchDetailsApp";
import { isFixtureDate } from "@/lib/live/fixture-link";
import { getMatchCoverage } from "@/lib/live/match-coverage";
import { getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export default async function MatchDetailsPage({
  params,
  searchParams,
}: {
  params: { date: string; id: string };
  searchParams: { from?: string };
}) {
  const date = isFixtureDate(params.date) ? params.date : null;
  const backHref = searchParams.from === "picks" ? "/picks" : date ? `/?date=${date}` : "/";

  const schedule = date ? await getLiveScheduleForDate(date).catch(() => null) : null;
  const match = schedule?.matches.find((item) => item.id === params.id) ?? null;
  const coverage = match ? await getMatchCoverage(match) : null;

  return (
    <MatchDetailsApp
      id={params.id}
      date={date}
      backHref={backHref}
      initialMatch={match}
      initialUpdatedAt={schedule?.updatedAt ?? null}
      initialCoverage={coverage}
    />
  );
}
