import { LiveMatchesApp } from "@/components/live/LiveMatchesApp";
import { isFixtureDate } from "@/lib/live/fixture-link";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams }: { searchParams: { date?: string | string[] } }) {
  const initialDates = {
    yesterday: getBangkokDateString(-1),
    today: getBangkokDateString(0),
    tomorrow: getBangkokDateString(1),
    plus2: getBangkokDateString(2),
    plus3: getBangkokDateString(3),
  };

  const initialData = await getLiveScheduleForDate(
    isFixtureDate(searchParams.date) ? searchParams.date : initialDates.today
  );
  return <LiveMatchesApp key={initialData.date} initialData={initialData} initialDates={initialDates} />;
}
