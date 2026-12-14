"use client";

import { Check, Copy, Layers, ShieldAlert } from "lucide-react";
import React, { useState } from "react";
import type { DailyHandicapStepsResponse, HandicapStepTicket } from "@/lib/live/stepBuilder";
import { useAppPreferences } from "./AppPreferencesProvider";

interface HandicapStepCardProps {
  dailySteps: DailyHandicapStepsResponse;
  onInspectMatchId?: (matchId: string) => void;
}

export function HandicapStepCard({ dailySteps, onInspectMatchId }: HandicapStepCardProps) {
  const { lang, t } = useAppPreferences();
  const [activeTier, setActiveTier] = useState<3 | 4 | 5>(3);
  const [copied, setCopied] = useState(false);

  const ticket: HandicapStepTicket =
    activeTier === 3
      ? dailySteps.step3
      : activeTier === 4
        ? dailySteps.step4
        : dailySteps.step5;

  function handleCopyTicket() {
    if (ticket.status !== "READY" || ticket.legs.length === 0) return;
    const header =
      lang === "th"
        ? `meBall สเต็ป ${ticket.tier} (เฉพาะ Handicap · ${dailySteps.dateBkk})`
        : `meBall Step ${ticket.tier} (Handicap Only · ${dailySteps.dateBkk})`;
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
              {t("จัดสเต็ปแฮนดิแคปวันนี้ (Step 3 / 4 / 5)", "Daily Handicap Step Builder (3 / 4 / 5)")}
            </h2>
            <span className="rounded border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-hdp)]">
              {t("เฉพาะราคาต่อ/รอง", "HANDICAP ONLY")}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t(
              "คัดเฉพาะคู่ที่ยังไม่เตะด้วยสูตร Step-Survival (ลดความเสี่ยงเสียเต็มจากสเต็ปแตก)",
              "Ranks upcoming fixtures by Step-Survival score to minimize full-loss accumulator bust risk."
            )}
          </p>
        </div>

        {/* 3 / 4 / 5 Tier Tabs */}
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Step tiers">
          {([
            { tier: 3 as const, ticket: dailySteps.step3, th: "สเต็ป 3", en: "Step 3" },
            { tier: 4 as const, ticket: dailySteps.step4, th: "สเต็ป 4", en: "Step 4" },
            { tier: 5 as const, ticket: dailySteps.step5, th: "สเต็ป 5", en: "Step 5" },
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
            {dailySteps.qualifiedCount}{" "}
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
                    <span className="font-semibold text-[var(--accent-pick)]">
                      {lang === "th" ? leg.leagueNameTh : leg.leagueNameEn}
                    </span>
                    <span>·</span>
                    <span className="font-mono-num">
                      {leg.dateBkk} {leg.kickoffTimeBkk}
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
                    {leg.isEstimatedOdds ? "*" : ""}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
            <span>
              {t(
                "* ราคาคูณ 1.90 โดยประมาณเมื่อ API ยังไม่ส่งราคาน้ำแฮนดิแคปจริง",
                "* 1.90 estimated fair odds shown when live spread price is unavailable."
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
    </section>
  );
}
