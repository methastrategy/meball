import { NextResponse } from "next/server";
import {
  captureUpcomingPicks,
  getLedgerSummary,
  reconcileLedgerWithSchedule,
} from "@/lib/live/ledger";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";

export const dynamic = "force-dynamic";

export async function GET() {
  const summary = getLedgerSummary();
  return NextResponse.json(summary, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST() {
  const offsets = [-2, -1, 0];
  const schedules = await Promise.allSettled(
    offsets.map((off) => getLiveScheduleForDate(getBangkokDateString(off)))
  );

  let capture = { captured: 0, skippedExisting: 0 };
  let totalSettled = 0;

  for (let i = 0; i < schedules.length; i++) {
    const res = schedules[i];
    if (res.status !== "fulfilled") continue;
    if (offsets[i] === 0) {
      capture = captureUpcomingPicks(res.value);
    }
    const rec = reconcileLedgerWithSchedule(res.value);
    totalSettled += rec.settled;
  }

  return NextResponse.json(
    {
      capture,
      reconcile: { settled: totalSettled },
      summary: getLedgerSummary(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
