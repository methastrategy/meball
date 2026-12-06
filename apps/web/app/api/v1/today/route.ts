import { NextRequest, NextResponse } from "next/server";
import { readTodayFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const dateParam = request.nextUrl.searchParams.get("date");
  const { status, body } = readTodayFromRelease(dateParam);
  return NextResponse.json(body, { status });
}
