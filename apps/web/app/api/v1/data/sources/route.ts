import { NextResponse } from "next/server";
import { readDataSourcesFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export function GET() {
  const { status, body } = readDataSourcesFromRelease();
  return NextResponse.json(body, { status });
}
