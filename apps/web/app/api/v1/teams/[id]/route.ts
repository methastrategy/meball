import { NextResponse } from "next/server";
import { readTeamFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export function GET(
  _request: Request,
  context: { params: { id: string } }
) {
  const { status, body } = readTeamFromRelease(context.params.id);
  return NextResponse.json(body, { status });
}
