"use client";

import { ChevronDown, ExternalLink, Layers } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";
import type { GradeHdp } from "@/lib/live/picks";
import type { DailyHandicapStepsResponse, HandicapStepTicket } from "@/lib/live/stepBuilder";
import type { StepLedgerSummary } from "@/lib/live/stepLedger";

interface StepMatrixBannerProps {
  dailySteps: DailyHandicapStepsResponse;
  stepHistory?: StepLedgerSummary;
  lang: "th" | "en";
  onInspectMatchId: (matchId: string) => void;
}

function getGradeDotColor(grade: GradeHdp): string {
  switch (grade) {
    case "FULL_WIN":
      return "bg-[var(--grade-full-win-bar)]";
    case "HALF_WIN":
      return "bg-[var(--grade-half-win-bar)]";
    case "PUSH":
      return "bg-[var(--grade-push-bar)]";
    case "HALF_LOSS":
      return "bg-[var(--grade-half-loss-bar)]";
    case "FULL_LOSS":
      return "bg-[var(--grade-full-loss-bar)]";
    default:
      return "bg-[var(--ink-muted)]";
  }
}

export function StepMatrixBanner({
  dailySteps,
  stepHistory,
  lang,
  onInspectMatchId,
}: StepMatrixBannerProps) {
  const [expanded, setExpanded] = useState(true);
  const [mode, setMode] = useState<"HANDICAP" | "MIXED">("HANDICAP");

  const suite = mode === "MIXED" ? dailySteps.mixedSteps : dailySteps;
  const activeTickets: HandicapStepTicket[] = [
    suite.step2,
    suite.step3,
    suite.step4,
    suite.step5,
  ];
  const recentSettled =
    stepHistory?.recentTickets.filter((t) => t.ticketStatus === "SETTLED").slice(0, 3) ?? [];

  return (
    <section
      data-testid="step-matrix-banner"
      aria-label={lang === "th" ? "โพยสเต็ปวันนี้ (Step 2 / 3 / 4 / 5)" : "Daily Step Matrix (2 / 3 / 4 / 5)"}
      className="min-w-0 overflow-hidden rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
    >
      {/* Banner Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-[var(--accent-hdp)]" />
          <h2 className="font-display truncate text-xs font-bold text-[var(--ink-primary)] sm:text-sm">
            {lang === "th"
              ? "โพยสเต็ปวันนี้ (Step 2 / 3 / 4 / 5)"
              : "Daily Step Matrix (Step 2 / 3 / 4 / 5)"}
          </h2>
          <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
            {lang === "th" ? `ผ่านเกณฑ์ ${suite.qualifiedCount} คู่` : `${suite.qualifiedCount} qualified`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mode toggle */}
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={lang === "th" ? "โหมดตลาดสเต็ป" : "Step market mode"}
          >
            <button
              type="button"
              aria-pressed={mode === "HANDICAP"}
              onClick={() => setMode("HANDICAP")}
              className={`touch-target rounded-[2px] px-2.5 text-[11px] font-semibold transition-colors duration-150 ${
                mode === "HANDICAP"
                  ? "bg-[var(--accent-hdp)] text-[#0b0d11]"
                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:text-[var(--ink-primary)]"
              }`}
            >
              {lang === "th" ? "เฉพาะ HDP" : "HDP Only"}
            </button>
            <button
              type="button"
              aria-pressed={mode === "MIXED"}
              onClick={() => setMode("MIXED")}
              className={`touch-target rounded-[2px] px-2.5 text-[11px] font-semibold transition-colors duration-150 ${
                mode === "MIXED"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:text-[var(--ink-primary)]"
              }`}
            >
              {lang === "th" ? "HDP + สูง/ต่ำ" : "HDP + O/U"}
            </button>
          </div>

          <Link
            href="/picks"
            className="touch-target gap-1 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)]"
          >
            <span>{lang === "th" ? "ประวัติทั้งหมด" : "Full History"}</span>
            <ExternalLink className="h-3 w-3" />
          </Link>

          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded
                ? lang === "th"
                  ? "พับตารางสเต็ป"
                  : "Collapse step matrix"
                : lang === "th"
                  ? "กางตารางสเต็ป"
                  : "Expand step matrix"
            }
            onClick={() => setExpanded((prev) => !prev)}
            className="touch-target rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:text-[var(--ink-primary)]"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                expanded ? "rotate-0" : "-rotate-90"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Collapsible Horizontal Matrix Table */}
      {expanded ? (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                <th scope="col" className="w-[74px] px-3 py-2 text-left">
                  {lang === "th" ? "สเต็ป" : "Step"}
                </th>
                {[1, 2, 3, 4, 5].map((n) => (
                  <th key={n} scope="col" className="px-2.5 py-2 text-left">
                    {lang === "th" ? `ทีม ${n}` : `Leg ${n}`}
                  </th>
                ))}
                <th scope="col" className="w-[150px] px-3 py-2 text-right">
                  {lang === "th" ? "ตัวคูณ / ผล" : "Mult / Result"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {/* Today's Active Tickets */}
              {activeTickets.map((ticket) => (
                <tr key={`active-${ticket.tier}`} className="bg-[var(--bg-surface)]">
                  <th
                    scope="row"
                    className="font-mono-num whitespace-nowrap px-3 py-2 text-left font-bold text-[var(--accent-hdp)]"
                  >
                    {lang === "th" ? `สเต็ป ${ticket.tier}` : `Step ${ticket.tier}`}
                  </th>
                  {ticket.status === "READY" ? (
                    <>
                      {[0, 1, 2, 3, 4].map((idx) => {
                        const leg = ticket.legs[idx];
                        if (!leg) {
                          return (
                            <td key={idx} className="px-2.5 py-2 text-[var(--ink-muted)]">
                              —
                            </td>
                          );
                        }
                        return (
                          <td key={leg.matchId} className="px-1.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectMatchId(leg.matchId)}
                              className="flex min-h-[44px] w-full flex-col justify-center rounded-[2px] px-2 py-1 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                            >
                              <span className="truncate text-[11px] font-semibold text-[var(--ink-primary)]">
                                {leg.pickLabel}
                              </span>
                              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                {leg.market === "OU" ? "O/U" : "HDP"} @{leg.odds.toFixed(2)} ·{" "}
                                {leg.nonLossProbPct}%
                              </span>
                            </button>
                          </td>
                        );
                      })}
                      <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right">
                        <span className="block font-bold text-[var(--accent-hdp)]">
                          {ticket.combinedMultiplier?.toFixed(2)}x
                        </span>
                        <span className="block text-[10px] text-[var(--grade-full-win)]">
                          {lang === "th"
                            ? `รอด ${ticket.jointSurvivalProbPct}%`
                            : `Surv. ${ticket.jointSurvivalProbPct}%`}
                        </span>
                      </td>
                    </>
                  ) : (
                    <td
                      colSpan={6}
                      className="px-3 py-2.5 text-[11px] text-[var(--ink-muted)]"
                    >
                      {lang === "th" ? ticket.abstainReasonTh : ticket.abstainReasonEn}
                    </td>
                  )}
                </tr>
              ))}

              {/* Recent Settled Step Tickets */}
              {recentSettled.length > 0 ? (
                <>
                  <tr className="bg-[var(--bg-muted)]">
                    <td
                      colSpan={7}
                      className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]"
                    >
                      {lang === "th" ? "ผลสเต็ปล่าสุด" : "Recent Settled Steps"}
                    </td>
                  </tr>
                  {recentSettled.map((rec) => {
                    const wonCount = rec.legs.filter(
                      (l) => l.grade === "FULL_WIN" || l.grade === "HALF_WIN"
                    ).length;
                    const lostCount = rec.legs.filter(
                      (l) => l.grade === "FULL_LOSS" || l.grade === "HALF_LOSS"
                    ).length;
                    return (
                      <tr key={rec.stepKey} className="bg-[var(--bg-canvas)]">
                        <th
                          scope="row"
                          className="font-mono-num whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold text-[var(--ink-secondary)]"
                        >
                          <span className="block">{rec.tier}</span>
                          <span className="block text-[9px] font-normal text-[var(--ink-muted)]">
                            {rec.dateBkk.slice(5)}
                          </span>
                        </th>
                        {[0, 1, 2, 3, 4].map((idx) => {
                          const leg = rec.legs[idx];
                          if (!leg) {
                            return (
                              <td key={idx} className="px-2.5 py-2 text-[var(--ink-muted)]">
                                —
                              </td>
                            );
                          }
                          return (
                            <td key={leg.matchId} className="px-2.5 py-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 shrink-0 rounded-full ${getGradeDotColor(leg.grade)}`}
                                />
                                <span className="truncate font-medium">{leg.pickLabel}</span>
                              </span>
                            </td>
                          );
                        })}
                        <td className="font-mono-num whitespace-nowrap px-3 py-2 text-right text-[11px]">
                          <span className="block font-semibold text-[var(--ink-primary)]">
                            {lang === "th"
                              ? `เข้า ${wonCount} เสีย ${lostCount}`
                              : `W${wonCount} L${lostCount}`}
                          </span>
                          {rec.ticketPnl !== null ? (
                            <span
                              className={`block text-[10px] font-bold ${
                                rec.ticketPnl >= 0
                                  ? "text-[var(--grade-full-win)]"
                                  : "text-[var(--grade-full-loss)]"
                              }`}
                            >
                              {rec.ticketPnl >= 0 ? "+" : ""}
                              {rec.ticketPnl.toFixed(2)}u
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
