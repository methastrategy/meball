import { PicksSummaryApp } from "@/components/live/PicksSummaryApp";
import { getPicksSummary } from "@/lib/live/picks";

export const dynamic = "force-dynamic";

export default async function PicksPage() {
  const data = await getPicksSummary();
  return <PicksSummaryApp initialData={data} />;
}
