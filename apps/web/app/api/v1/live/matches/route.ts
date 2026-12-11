import { NextRequest, NextResponse } from "next/server";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";
import { getMatchCoverage } from "@/lib/live/match-coverage";
import { isFixtureDate } from "@/lib/live/fixture-link";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const dateParam = request.nextUrl.searchParams.get("date");
  if (dateParam && !isFixtureDate(dateParam)) {
    return NextResponse.json(
      { error: { code: "INVALID_DATE", message: "date must be YYYY-MM-DD" } },
      { status: 422 }
    );
  }

  const targetDate = dateParam || getBangkokDateString(0);
  const payload = await getLiveScheduleForDate(targetDate);
  const matchId = request.nextUrl.searchParams.get("matchId");
  const match = matchId ? payload.matches.find((item) => item.id === matchId) : undefined;
  const result = matchId ? { ...payload, coverage: match ? await getMatchCoverage(match) : null } : payload;
  return NextResponse.json(result, {
    status: 200,
    headers: {
      "Cache-Control": "s-maxage=30, stale-while-revalidate=60",
    },
  });
}
