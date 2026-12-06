import { NextResponse } from "next/server";
import { getPicksSummary } from "@/lib/live/picks";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getPicksSummary();
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "s-maxage=60, stale-while-revalidate=120",
    },
  });
}
