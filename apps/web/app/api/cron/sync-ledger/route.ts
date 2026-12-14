import { NextRequest, NextResponse } from "next/server";
import {
  captureUpcomingPicksAsync,
  getLedgerSummaryAsync,
  reconcileLedgerWithScheduleAsync,
} from "@/lib/live/ledger";
import { getBangkokDateString, getLiveScheduleForDate } from "@/lib/live/schedule";
import { buildDailyHandicapSteps } from "@/lib/live/stepBuilder";
import {
  captureDailyStepsAsync,
  getStepLedgerSummaryAsync,
  reconcileStepTicketsWithScheduleAsync,
} from "@/lib/live/stepLedger";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Allow local dev when CRON_SECRET is unset; in production on Vercel, CRON_SECRET should be configured
    return process.env.VERCEL !== "1";
  }
  const authHeader = req.headers.get("authorization") ?? "";
  return authHeader === `Bearer ${secret}`;
}

async function handleCronSync(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const offsets = [-2, -1, 0];
  const schedules = await Promise.allSettled(
    offsets.map((off) => getLiveScheduleForDate(getBangkokDateString(off)))
  );

  let capture = { captured: 0, skippedExisting: 0, supabaseSynced: false };
  let totalSettled = 0;
  let stepCapture = { captured: 0, supabaseSynced: false };
  let stepSettled = 0;
  let supabaseSynced = false;

  for (let i = 0; i < schedules.length; i++) {
    const res = schedules[i];
    if (res.status !== "fulfilled") continue;
    if (offsets[i] === 0) {
      capture = await captureUpcomingPicksAsync(res.value);
      supabaseSynced = supabaseSynced || capture.supabaseSynced;

      const todayBkk = getBangkokDateString(0);
      const dailySteps = buildDailyHandicapSteps(res.value.matches, todayBkk);
      stepCapture = await captureDailyStepsAsync(dailySteps);
      supabaseSynced = supabaseSynced || stepCapture.supabaseSynced;
    }
    const rec = await reconcileLedgerWithScheduleAsync(res.value);
    totalSettled += rec.settled;
    supabaseSynced = supabaseSynced || rec.supabaseSynced;

    const stepRec = await reconcileStepTicketsWithScheduleAsync(res.value);
    stepSettled += stepRec.settled;
    supabaseSynced = supabaseSynced || stepRec.supabaseSynced;
  }

  return NextResponse.json(
    {
      ok: true,
      syncedAt: new Date().toISOString(),
      capture: { captured: capture.captured, skippedExisting: capture.skippedExisting },
      reconcile: { settled: totalSettled },
      stepCapture: { captured: stepCapture.captured },
      stepReconcile: { settled: stepSettled },
      supabaseSynced,
      summary: await getLedgerSummaryAsync(),
      stepSummary: await getStepLedgerSummaryAsync(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function GET(req: NextRequest) {
  return handleCronSync(req);
}

export async function POST(req: NextRequest) {
  return handleCronSync(req);
}
