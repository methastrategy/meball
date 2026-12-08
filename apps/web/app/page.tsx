import { LiveMatchesApp } from "@/components/live/LiveMatchesApp";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams?: { view?: string | string[] } }) {
  const requested = searchParams?.view;
  const view = requested === "leagues" || requested === "favorites" || requested === "settings" ? requested : "matches";
  const initialDates = {
    yesterday: getBangkokDateString(-1),
    today: getBangkokDateString(0),
    tomorrow: getBangkokDateString(1),
    plus2: getBangkokDateString(2),
    plus3: getBangkokDateString(3),
  };

  const initialData = view === "settings"
    ? { date: initialDates.today, updatedAt: new Date().toISOString(), counts: { total: 0, live: 0, upcoming: 0, finished: 0, picks: 0 }, matches: [] }
    : await getLiveScheduleForDate(initialDates.today);
  return <LiveMatchesApp key={view} initialData={initialData} initialDates={initialDates} view={view} />;
}
