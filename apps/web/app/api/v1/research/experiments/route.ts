import { NextResponse } from "next/server";
import { readExperimentsFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export function GET() {
  const { status, body } = readExperimentsFromRelease();
  return NextResponse.json(body, { status });
}
