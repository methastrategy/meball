import { NextResponse } from "next/server";
import {
  captureUpcomingPicksAsync,
  getLedgerSummaryAsync,
  reconcileLedgerWithScheduleAsync,
} from "@/lib/live/ledger";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";
import { buildDailyHandicapSteps } from "@/lib/live/stepBuilder";
import {
  captureDailyStepsAsync,
  reconcileStepTicketsWithScheduleAsync,
} from "@/lib/live/stepLedger";

export const dynamic = "force-dynamic";

export async function GET() {
  const summary = await getLedgerSummaryAsync();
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

  let capture = { captured: 0, skippedExisting: 0, supabaseSynced: false };
  let totalSettled = 0;
  let supabaseSynced = false;

  for (let i = 0; i < schedules.length; i++) {
    const res = schedules[i];
    if (res.status !== "fulfilled") continue;
    if (offsets[i] === 0) {
      capture = await captureUpcomingPicksAsync(res.value);
      supabaseSynced = supabaseSynced || capture.supabaseSynced;

      const todayBkk = getBangkokDateString(0);
      const dailySteps = buildDailyHandicapSteps(res.value.matches, todayBkk);
      const stepCap = await captureDailyStepsAsync(dailySteps);
      supabaseSynced = supabaseSynced || stepCap.supabaseSynced;
    }
    const rec = await reconcileLedgerWithScheduleAsync(res.value);
    totalSettled += rec.settled;
    supabaseSynced = supabaseSynced || rec.supabaseSynced;

    const stepRec = await reconcileStepTicketsWithScheduleAsync(res.value);
    supabaseSynced = supabaseSynced || stepRec.supabaseSynced;
  }

  return NextResponse.json(
    {
      capture: { captured: capture.captured, skippedExisting: capture.skippedExisting },
      reconcile: { settled: totalSettled },
      supabaseSynced,
      summary: await getLedgerSummaryAsync(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
