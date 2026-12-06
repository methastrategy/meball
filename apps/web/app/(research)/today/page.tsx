import { TodayWorkspace } from "@/components/research/TodayWorkspace";
import { readTodayFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function TodayPage({
  searchParams,
}: {
  searchParams?: { date?: string };
}) {
  const { body } = readTodayFromRelease(searchParams?.date);
  return <TodayWorkspace initialData={body.data} meta={body.meta} error={body.error} />;
}
