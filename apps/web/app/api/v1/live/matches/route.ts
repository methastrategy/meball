import { NextRequest, NextResponse } from "next/server";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const dateParam = request.nextUrl.searchParams.get("date");
  if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    return NextResponse.json(
      { error: { code: "INVALID_DATE", message: "date must be YYYY-MM-DD" } },
      { status: 422 }
    );
  }

  const targetDate = dateParam || getBangkokDateString(0);
  const forceRefresh = request.nextUrl.searchParams.get("force") === "1";
  const payload = await getLiveScheduleForDate(targetDate, { forceRefresh });
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "s-maxage=30, stale-while-revalidate=60",
    },
  });
}
