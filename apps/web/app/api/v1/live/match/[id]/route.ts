import { NextRequest, NextResponse } from "next/server";
import { getLiveMatchDetail, isValidMatchId } from "@/lib/live/matchDetail";

export async function GET(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const id = context.params?.id ?? "";
  if (!isValidMatchId(id)) {
    return NextResponse.json(
      { error: { code: "INVALID_MATCH_ID", message: "Invalid match ID format." } },
      { status: 400 }
    );
  }

  const league = request.nextUrl.searchParams.get("league");
  const status = request.nextUrl.searchParams.get("status");

  try {
    const detail = await getLiveMatchDetail(id, league, status);
    const cacheControl =
      detail.provider === "UNAVAILABLE"
        ? detail.unavailableReason === "NON_ESPN_EVENT_ID"
          ? "public, s-maxage=60"
          : "no-store"
        : `public, s-maxage=${status === "FINISHED" ? 3600 : 20}, stale-while-revalidate=60`;
    return NextResponse.json(detail, {
      status: 200,
      headers: {
        "Cache-Control": cacheControl,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          code: "MATCH_DETAIL_FETCH_FAILED",
          message: err instanceof Error ? err.message : "Failed to load match detail",
        },
      },
      { status: 500 }
    );
  }
}
