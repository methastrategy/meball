"use client";

import { Check, Copy, History, Layers, ShieldAlert } from "lucide-react";
import React, { useState } from "react";
import type { GradeHdp } from "@/lib/live/picks";
import type { DailyHandicapStepsResponse, HandicapStepTicket } from "@/lib/live/stepBuilder";
import type { StepLedgerSummary } from "@/lib/live/stepLedger";
import { useAppPreferences } from "./AppPreferencesProvider";

interface HandicapStepCardProps {
  dailySteps: DailyHandicapStepsResponse;
  stepHistory?: StepLedgerSummary;
  onInspectMatchId?: (matchId: string) => void;
}

function renderStepLegGradeBadge(grade: GradeHdp, lang: "th" | "en") {
  const g = grade ?? "PENDING";
  const cfgMap: Record<Exclude<GradeHdp, null>, { cls: string; th: string; en: string }> = {
    FULL_WIN: {
      cls: "border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] text-[var(--grade-full-win)]",
      th: "เต็ม",
      en: "FW",
    },
    HALF_WIN: {
      cls: "border-[var(--grade-half-win-border)] bg-[var(--grade-half-win-bg)] text-[var(--grade-half-win)]",
      th: "ครึ่ง",
      en: "HW",
    },
    PUSH: {
      cls: "border-[var(--grade-push-border)] bg-[var(--grade-push-bg)] text-[var(--grade-push)]",
      th: "เจ๊า",
      en: "P",
    },
    HALF_LOSS: {
      cls: "border-[var(--grade-half-loss-border)] bg-[var(--grade-half-loss-bg)] text-[var(--grade-half-loss)]",
      th: "เสียครึ่ง",
      en: "HL",
    },
    FULL_LOSS: {
      cls: "border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] text-[var(--grade-full-loss)]",
      th: "เสียเต็ม",
      en: "FL",
    },
    PENDING: {
      cls: "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]",
      th: "รอผล",
      en: "Wait",
    },
  };
  const cfg = cfgMap[g];
  return (
    <span
      data-grade={g}
      className={`font-mono-num rounded border px-1.5 py-0.5 text-[10px] font-bold ${cfg.cls}`}
    >
      {lang === "th" ? cfg.th : cfg.en}
    </span>
  );
}

export function HandicapStepCard({
  dailySteps,
  stepHistory,
  onInspectMatchId,
}: HandicapStepCardProps) {
  const { lang, t } = useAppPreferences();
  const [stepMode, setStepMode] = useState<"HANDICAP" | "MIXED">("HANDICAP");
  const [activeTier, setActiveTier] = useState<2 | 3 | 4 | 5>(3);
  const [copied, setCopied] = useState(false);

  const activeSuite = stepMode === "MIXED" ? dailySteps.mixedSteps : dailySteps;
  const ticket: HandicapStepTicket =
    activeTier === 2
      ? activeSuite.step2
      : activeTier === 3
        ? activeSuite.step3
        : activeTier === 4
          ? activeSuite.step4
          : activeSuite.step5;

  function handleCopyTicket() {
    if (ticket.status !== "READY" || ticket.legs.length === 0) return;
    const modeLabel =
      stepMode === "MIXED"
        ? lang === "th"
          ? "ผสมทุกตลาด"
          : "Mixed Markets"
        : lang === "th"
          ? "เฉพาะ Handicap"
          : "Handicap Only";
    const header =
      lang === "th"
        ? `meBall สเต็ป ${ticket.tier} (${modeLabel} · ${dailySteps.dateBkk})`
        : `meBall Step ${ticket.tier} (${modeLabel} · ${dailySteps.dateBkk})`;
    const lines = ticket.legs.map(
      (leg, idx) =>
        `${idx + 1}. ${leg.homeName} vs ${leg.awayName} -> ${leg.pickLabel} (@${leg.odds.toFixed(2)} | ไม่แพ้เต็ม ${leg.nonLossProbPct}%)`
    );
    const footer =
      lang === "th"
        ? `ตัวคูณรวม ~${ticket.combinedMultiplier?.toFixed(2)}x | โอกาสไม่แพ้เต็มรวม ${ticket.jointSurvivalProbPct}%`
        : `Est. Mult ~${ticket.combinedMultiplier?.toFixed(2)}x | Joint Survival ${ticket.jointSurvivalProbPct}%`;
    const text = [header, ...lines, footer].join("\n");
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section
      data-testid="handicap-step-card"
      aria-label={t("จัดสเต็ปแฮนดิแคปวันนี้", "Daily Handicap Step Builder")}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-[var(--accent-hdp)]" />
            <h2 className="font-display text-sm font-bold text-[var(--ink-primary)] sm:text-base">
              {t("จัดสเต็ปวันนี้ (Step 2 / 3 / 4 / 5)", "Daily Step Builder (2 / 3 / 4 / 5)")}
            </h2>
            <span className="rounded border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-hdp)]">
              {stepMode === "MIXED"
                ? t("ผสม AH · 1X2 · สูง/ต่ำ", "MIXED MARKETS")
                : t("เฉพาะราคาต่อ/รอง", "HANDICAP ONLY")}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t(
              "คัดเฉพาะคู่ที่มีราคาตลาดจริงและยังไม่เตะ ด้วยสูตร Step-Survival (ลดความเสี่ยงสเต็ปแตก)",
              "Ranks upcoming real-odds fixtures by Step-Survival score to minimize accumulator bust risk."
            )}
          </p>

          {/* Market Mode Switch */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("โหมดตลาดสเต็ป", "Step market mode")}>
            <button
              type="button"
              aria-pressed={stepMode === "HANDICAP"}
              onClick={() => setStepMode("HANDICAP")}
              className={`touch-target rounded-lg px-3 text-xs font-semibold transition-colors duration-150 ${
                stepMode === "HANDICAP"
                  ? "border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:text-[var(--ink-primary)]"
              }`}
            >
              {t("เฉพาะต่อ/รอง (HDP)", "Handicap Only")}
            </button>
            <button
              type="button"
              aria-pressed={stepMode === "MIXED"}
              onClick={() => setStepMode("MIXED")}
              className={`touch-target rounded-lg px-3 text-xs font-semibold transition-colors duration-150 ${
                stepMode === "MIXED"
                  ? "border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:text-[var(--ink-primary)]"
              }`}
            >
              {t("ผสมทุกตลาด (AH · 1X2 · สูง/ต่ำ)", "Mixed (AH · 1X2 · O/U)")}
            </button>
          </div>
        </div>

        {/* 2 / 3 / 4 / 5 Tier Tabs */}
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Step tiers">
          {([
            { tier: 2 as const, ticket: activeSuite.step2, th: "สเต็ป 2", en: "Step 2" },
            { tier: 3 as const, ticket: activeSuite.step3, th: "สเต็ป 3", en: "Step 3" },
            { tier: 4 as const, ticket: activeSuite.step4, th: "สเต็ป 4", en: "Step 4" },
            { tier: 5 as const, ticket: activeSuite.step5, th: "สเต็ป 5", en: "Step 5" },
          ]).map((item) => {
            const selected = activeTier === item.tier;
            return (
              <button
                key={item.tier}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTier(item.tier)}
                className={`touch-target gap-1.5 rounded-lg px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  selected
                    ? "border border-[var(--accent-hdp)] bg-[var(--accent-hdp-bg)] text-[var(--accent-hdp)] [&:hover]:opacity-95"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)]"
                }`}
              >
                <span>{t(item.th, item.en)}</span>
                {item.ticket.status === "ABSTAIN" ? (
                  <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1 py-0.5 text-[10px] text-[var(--ink-muted)]">
                    ABSTAIN
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-[var(--ink-muted)]">
            {t("โอกาสไม่แพ้เต็มรวม", "Joint Survival")}
          </p>
          <p className="font-mono-num mt-1 text-base font-bold text-[var(--grade-full-win)] sm:text-lg">
            {ticket.jointSurvivalProbPct !== null ? `${ticket.jointSurvivalProbPct}%` : "-"}
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-[var(--ink-muted)]">
            {t("ตัวคูณโดยประมาณ", "Est. Multiplier")}
          </p>
          <p className="font-mono-num mt-1 text-base font-bold text-[var(--accent-hdp)] sm:text-lg">
            {ticket.combinedMultiplier !== null ? `${ticket.combinedMultiplier.toFixed(2)}x` : "-"}
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-[var(--ink-muted)]">
            {t("คู่ผ่านเกณฑ์วันนี้", "Qualified Pool")}
          </p>
          <p className="font-mono-num mt-1 text-base font-bold text-[var(--ink-primary)] sm:text-lg">
            {activeSuite.qualifiedCount}{" "}
            <span className="text-xs font-normal text-[var(--ink-muted)]">{t("คู่", "legs")}</span>
          </p>
        </div>
      </div>

      {/* Ticket Content or Explicit ABSTAIN */}
      {ticket.status === "ABSTAIN" ? (
        <div
          data-testid={`step-${ticket.tier}-abstain`}
          className="mt-3 flex items-start gap-2.5 rounded-lg border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] p-3 text-xs text-[var(--accent-hdp)]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              {t(`ABSTAIN · งดจัดสเต็ป ${ticket.tier}`, `ABSTAIN · Step ${ticket.tier} Skipped`)}
            </p>
            <p className="mt-0.5 text-[11px] opacity-90">
              {lang === "th" ? ticket.abstainReasonTh : ticket.abstainReasonEn}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {ticket.legs.map((leg, idx) => (
              <button
                key={leg.matchId}
                type="button"
                onClick={() => onInspectMatchId?.(leg.matchId)}
                className="flex w-full flex-col gap-2 px-3 py-2.5 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <span className="font-mono-num font-bold text-[var(--accent-hdp)]">
                      #{idx + 1}
                    </span>
                    <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-secondary)]">
                      {leg.market ?? "HDP"}
                    </span>
                    <span className="font-semibold text-[var(--accent-pick)]">
                      {lang === "th" ? leg.leagueNameTh : leg.leagueNameEn}
                    </span>
                    <span>·</span>
                    <span className="font-mono-num">
                      {leg.dateBkk} {leg.kickoffTimeBkk}
                      {leg.isNextDayKickoff ? (
                        <span className="ml-0.5 font-bold text-[var(--accent-hdp)]">+1</span>
                      ) : null}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-semibold text-[var(--ink-primary)] sm:text-sm">
                    {leg.homeName} <span className="text-[var(--ink-muted)]">vs</span> {leg.awayName}
                  </p>
                  {/* 5-color outcome distribution bar */}
                  <div
                    aria-hidden="true"
                    className="mt-1.5 flex h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                  >
                    <div className="bg-[var(--grade-full-win-bar)]" style={{ width: `${leg.pFullWinPct}%` }} />
                    <div className="bg-[var(--grade-half-win-bar)]" style={{ width: `${leg.pHalfWinPct}%` }} />
                    <div className="bg-[var(--grade-push-bar)]" style={{ width: `${leg.pPushPct}%` }} />
                    <div className="bg-[var(--grade-half-loss-bar)]" style={{ width: `${leg.pHalfLossPct}%` }} />
                    <div className="bg-[var(--grade-full-loss-bar)]" style={{ width: `${leg.pFullLossPct}%` }} />
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  <span className="font-mono-num text-[11px] text-[var(--ink-secondary)]">
                    {t(
                      `ไม่แพ้เต็ม ${leg.nonLossProbPct}% · เต็ม ${leg.pFullWinPct}%`,
                      `Safe ${leg.nonLossProbPct}% · FW ${leg.pFullWinPct}%`
                    )}
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] px-2.5 py-1 text-xs font-bold text-[var(--grade-full-win)]">
                    {leg.pickLabel}
                  </span>
                  <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                    @{leg.odds.toFixed(2)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
            <span>
              {t(
                "คัดเฉพาะคู่ที่มีราคาตลาดจริงเท่านั้น (งดใช้ราคาสมมติ)",
                "Strict real market odds only (no estimated lines or odds)."
              )}
            </span>
            <button
              type="button"
              onClick={handleCopyTicket}
              className="touch-target gap-1.5 rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-3 text-xs font-semibold text-[var(--accent-pick)] transition-[background-color,opacity,transform] duration-150 [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>
                {copied
                  ? t("คัดลอกโพยแล้ว", "Copied!")
                  : t(`คัดลอกโพยสเต็ป ${ticket.tier}`, `Copy Step ${ticket.tier}`)}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Historical Step 3 / 4 / 5 Track Record */}
      {stepHistory ? (
        <div
          data-testid="step-track-record"
          className="mt-4 border-t border-[var(--border-hairline)] pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[var(--accent-hdp)]" />
              <h3 className="font-display text-xs font-bold text-[var(--ink-primary)] sm:text-sm">
                {t("ประวัติผลงานสเต็ป 2 / 3 / 4 / 5 ย้อนหลัง", "Step 2 / 3 / 4 / 5 Track Record")}
              </h3>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
              {t(
                `บันทึกแล้ว ${stepHistory.totalTickets} โพย · ตรวจผล ${stepHistory.settledTickets}`,
                `${stepHistory.totalTickets} tickets · ${stepHistory.settledTickets} settled`
              )}
            </span>
          </div>

          {/* Per-Tier Survival & ROI Summary */}
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {([
              stepHistory.byTier["2"],
              stepHistory.byTier["3"],
              stepHistory.byTier["4"],
              stepHistory.byTier["5"],
            ]).map(
              (tierStat) => (
                <div
                  key={tierStat.tier}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {t(`สเต็ป ${tierStat.tier}`, `Step ${tierStat.tier}`)}
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                      {tierStat.settled}/{tierStat.played} {t("โพย", "settled")}
                    </span>
                  </div>
                  <div className="font-mono-num mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--grade-full-win)]">
                      {tierStat.survivalRatePct !== null ? `${tierStat.survivalRatePct}%` : "-"}
                      <span className="ml-1 text-[10px] font-normal text-[var(--ink-muted)]">
                        {t("รอด", "surv.")}
                      </span>
                    </span>
                    <span
                      className={`text-xs font-bold ${
                        tierStat.flatRoiPct === null
                          ? "text-[var(--ink-muted)]"
                          : tierStat.flatRoiPct >= 0
                            ? "text-[var(--grade-full-win)]"
                            : "text-[var(--grade-full-loss)]"
                      }`}
                    >
                      {tierStat.flatRoiPct !== null
                        ? `${tierStat.flatRoiPct >= 0 ? "+" : ""}${tierStat.flatRoiPct}% ROI`
                        : t("รอผล", "Pending")}
                    </span>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Recent Step Tickets with 5-color leg grades */}
          {stepHistory.recentTickets.length === 0 ? (
            <p className="mt-2.5 text-xs text-[var(--ink-muted)]">
              {t(
                "ยังไม่มีประวัติโพยสเต็ปที่บันทึก ระบบจะเก็บโพย READY ของแต่ละวันให้อัตโนมัติ",
                "No historical step tickets recorded yet. Daily READY tickets are captured automatically."
              )}
            </p>
          ) : (
            <div className="mt-2.5 space-y-2">
              {stepHistory.recentTickets.slice(0, 6).map((rec) => (
                <div
                  key={rec.stepKey}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-[var(--accent-hdp)]">
                        {t(`สเต็ป ${rec.tier}`, `Step ${rec.tier}`)}
                      </span>
                      <span className="font-mono-num text-[var(--ink-muted)]">{rec.dateBkk}</span>
                      {rec.combinedMultiplier !== null ? (
                        <span className="font-mono-num text-[11px] text-[var(--ink-secondary)]">
                          @{rec.combinedMultiplier.toFixed(2)}x
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {rec.ticketStatus === "SETTLED" ? (
                        <>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                              rec.survived
                                ? "border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] text-[var(--grade-full-win)]"
                                : "border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] text-[var(--grade-full-loss)]"
                            }`}
                          >
                            {rec.survived
                              ? t("รอดสเต็ป", "SURVIVED")
                              : t("สเต็ปแตก", "BUSTED")}
                          </span>
                          {rec.ticketPnl !== null ? (
                            <span
                              className={`font-mono-num text-xs font-bold ${
                                rec.ticketPnl >= 0
                                  ? "text-[var(--grade-full-win)]"
                                  : "text-[var(--grade-full-loss)]"
                              }`}
                            >
                              {rec.ticketPnl >= 0 ? "+" : ""}
                              {rec.ticketPnl.toFixed(2)}u
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                          {t("รอผล", "PENDING")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {rec.legs.map((leg) => (
                      <div
                        key={leg.matchId}
                        className="flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px]"
                      >
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {leg.pickLabel}
                        </span>
                        {renderStepLegGradeBadge(leg.grade, lang)}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
