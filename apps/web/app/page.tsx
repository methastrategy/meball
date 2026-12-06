import { LiveMatchesApp } from "@/components/live/LiveMatchesApp";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialDates = {
    yesterday: getBangkokDateString(-1),
    today: getBangkokDateString(0),
    tomorrow: getBangkokDateString(1),
    plus2: getBangkokDateString(2),
    plus3: getBangkokDateString(3),
  };

  const initialData = await getLiveScheduleForDate(initialDates.today);
  return <LiveMatchesApp initialData={initialData} initialDates={initialDates} />;
}
