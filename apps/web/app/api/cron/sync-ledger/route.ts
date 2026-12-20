import { NextRequest, NextResponse } from "next/server";
import {
  captureUpcomingPicksAsync,
  getLedgerSummaryAsync,
  reconcileLedgerWithScheduleAsync,
  refreshClosingOddsForPendingAsync,
} from "@/lib/live/ledger";
import { getBangkokDateString, getLiveScheduleForDate, type LiveMatchItem } from "@/lib/live/schedule";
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

  const todayBkk = getBangkokDateString();
  const offsets = [-2, -1, 0, 1];
  const schedules = await Promise.allSettled(
    offsets.map((off) => getLiveScheduleForDate(getBangkokDateString(off)))
  );

  const upcomingPool: LiveMatchItem[] = [];
  let totalCaptured = 0;
  let totalSkipped = 0;
  let totalSettled = 0;
  let closingRefreshed = 0;
  let stepSettled = 0;
  let supabaseSynced = false;

  for (let i = 0; i < schedules.length; i++) {
    const res = schedules[i];
    if (res.status !== "fulfilled") continue;
    if (offsets[i] >= 0) {
      const capture = await captureUpcomingPicksAsync(res.value);
      totalCaptured += capture.captured;
      totalSkipped += capture.skippedExisting;
      supabaseSynced = supabaseSynced || capture.supabaseSynced;
      if (offsets[i] === 0) {
        upcomingPool.push(...res.value.matches.filter((match) => match.status === "UPCOMING"));
      }
    }
    const closing = await refreshClosingOddsForPendingAsync(res.value);
    closingRefreshed += closing.closingRefreshed;
    supabaseSynced = supabaseSynced || closing.supabaseSynced;

    const rec = await reconcileLedgerWithScheduleAsync(res.value);
    totalSettled += rec.settled;
    supabaseSynced = supabaseSynced || rec.supabaseSynced;

    const stepRec = await reconcileStepTicketsWithScheduleAsync(res.value);
    stepSettled += stepRec.settled;
    supabaseSynced = supabaseSynced || stepRec.supabaseSynced;
  }

  const stepCapture = await captureDailyStepsAsync(buildDailyHandicapSteps(upcomingPool, todayBkk));
  supabaseSynced = supabaseSynced || stepCapture.supabaseSynced;

  return NextResponse.json(
    {
      ok: true,
      syncedAt: new Date().toISOString(),
      captured: totalCaptured,
      settled: totalSettled,
      closingRefreshed,
      capture: { captured: totalCaptured, skippedExisting: totalSkipped },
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
