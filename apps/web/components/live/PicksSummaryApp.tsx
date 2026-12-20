"use client";

import { ChevronRight, Database, Lock } from "lucide-react";
import React, { useMemo, useState } from "react";
import type { LiveMatchItem } from "@/lib/live/schedule";
import type { Grade1x2, GradeHdp, GradedPickItem, PicksSummaryResponse } from "@/lib/live/picks";
import { useAppPreferences } from "./AppPreferencesProvider";
import { AppShell } from "./AppShell";
import { HandicapStepCard } from "./HandicapStepCard";
import { MatchInspectorPanel } from "./MatchInspectorPanel";
import { ShadowLedgerCard, usePaperLedger } from "./ShadowLedgerCard";
import { LedgerAnalyticsCard } from "./LedgerAnalyticsCard";

interface PicksSummaryAppProps {
  initialData: PicksSummaryResponse;
}

type ViewTab = "UPCOMING" | "PAST" | "ALL";
type MarketFilter = "ALL" | "1X2" | "HDP";

function render1x2Badge(grade: Grade1x2, lang: "th" | "en") {
  if (!grade) return null;
  if (grade === "WIN") {
    return (
      <span className="rounded border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--grade-full-win)]">
        {lang === "th" ? "ชนะ" : "Win"}
      </span>
    );
  }
  if (grade === "LOSS") {
    return (
      <span className="rounded border border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--grade-full-loss)]">
        {lang === "th" ? "แพ้" : "Loss"}
      </span>
    );
  }
  return (
    <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
      {lang === "th" ? "รอผล" : "Pending"}
    </span>
  );
}

function renderHdpBadge(grade: GradeHdp, lang: "th" | "en") {
  if (!grade) return null;
  const map: Record<Exclude<GradeHdp, null>, { cls: string; th: string; en: string }> = {
    FULL_WIN: {
      cls: "border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] text-[var(--grade-full-win)]",
      th: "ชนะเต็ม",
      en: "Full Win",
    },
    HALF_WIN: {
      cls: "border border-[var(--grade-half-win-border)] bg-[var(--grade-half-win-bg)] text-[var(--grade-half-win)]",
      th: "ชนะครึ่ง",
      en: "Half Win",
    },
    PUSH: {
      cls: "border border-[var(--grade-push-border)] bg-[var(--grade-push-bg)] text-[var(--grade-push)]",
      th: "เสมอ",
      en: "Push",
    },
    HALF_LOSS: {
      cls: "border border-[var(--grade-half-loss-border)] bg-[var(--grade-half-loss-bg)] text-[var(--grade-half-loss)]",
      th: "แพ้ครึ่ง",
      en: "Half Loss",
    },
    FULL_LOSS: {
      cls: "border border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] text-[var(--grade-full-loss)]",
      th: "แพ้เต็ม",
      en: "Full Loss",
    },
    PENDING: {
      cls: "border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-muted)]",
      th: "รอผล",
      en: "Pending",
    },
  };
  const cfg = map[grade];
  return (
    <span data-grade={grade} className={`rounded px-2 py-0.5 text-[11px] font-bold ${cfg.cls}`}>
      {lang === "th" ? cfg.th : cfg.en}
    </span>
  );
}

export function PicksSummaryApp({ initialData }: PicksSummaryAppProps) {
  const ledger = usePaperLedger();
  const { lang, t } = useAppPreferences();
  const [viewTab, setViewTab] = useState<ViewTab>("ALL");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("ALL");
  const [leagueFilter, setLeagueFilter] = useState<string>("ALL");
  const [selectedPick, setSelectedPick] = useState<LiveMatchItem | null>(null);

  const updatedBkk = useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Bangkok",
      }).format(new Date(initialData.updatedAt));
    } catch {
      return "--:--";
    }
  }, [initialData.updatedAt]);

  const availableLeagues = useMemo(() => {
    const map = new Map<string, { code: string; nameTh: string; nameEn: string }>();
    for (const p of initialData.picks) {
      if (!map.has(p.leagueCode)) {
        map.set(p.leagueCode, { code: p.leagueCode, nameTh: p.leagueNameTh, nameEn: p.leagueNameEn });
      }
    }
    return Array.from(map.values());
  }, [initialData.picks]);

  const filteredPicks = useMemo(() => {
    return initialData.picks.filter((p) => {
      if (viewTab === "UPCOMING" && p.bucket !== "UPCOMING_OR_TODAY") return false;
      if (viewTab === "PAST" && p.bucket !== "PAST_SETTLED") return false;
      if (marketFilter === "1X2" && p.verdict.verdict1x2.status !== "PICK") return false;
      if (marketFilter === "HDP" && p.verdict.verdictHandicap.status !== "PICK") return false;
      if (leagueFilter !== "ALL" && p.leagueCode !== leagueFilter) return false;
      return true;
    });
  }, [initialData.picks, viewTab, marketFilter, leagueFilter]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, GradedPickItem[]>();
    for (const p of filteredPicks) {
      const arr = map.get(p.dateBkk);
      if (arr) arr.push(p);
      else map.set(p.dateBkk, [p]);
    }
    return Array.from(map.entries());
  }, [filteredPicks]);

  const s1 = initialData.stats1x2;
  const sh = initialData.statsHandicap;

  const s1Total = Math.max(1, s1.settled);
  const shTotal = Math.max(1, sh.settled);

  return (
    <AppShell activeTab="picks">
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-2xl">
              {t("สรุปผลงาน & ทรรศนะที่คัดให้", "Picks & Track Record")}
            </h1>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {t(
                "แสดงเฉพาะคู่ที่เครื่องมือคัดกรองให้เล่นเท่านั้น (คลิกที่แต่ละคู่เพื่อเปิด Quant Inspector)",
                "Shows only recommended picks across recent results, today, and 1-2 days ahead. Click any row to inspect."
              )}
            </p>
          </div>
          <div
            data-testid="cache-freshness-badge"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] text-[var(--ink-muted)]"
          >
            <Database className="h-3.5 w-3.5 text-[var(--accent-pick)]" />
            <span className="font-mono-num">
              {t(`อัปเดต ${updatedBkk} น. · แคชวันจบแล้ว`, `Updated ${updatedBkk} BKK · Settled Cache`)}
            </span>
          </div>
        </div>

        {/* 3 Clean Summary Cards with Visual Ratio Bars */}
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {t("ผลงาน 1X2 ย้อนหลัง", "1X2 Track Record")}
            </p>
            <p className="font-mono-num mt-1.5 text-2xl font-bold text-[var(--accent-pick)]">
              {s1.winRatePct !== null ? `${s1.winRatePct}%` : "—"}
            </p>
            <p className="font-mono-num mt-1 text-xs text-[var(--ink-secondary)]">
              {t(`เข้าเป้า ${s1.wins} · พลาด ${s1.losses}`, `Win ${s1.wins} · Loss ${s1.losses}`)}
            </p>
            {s1.settled > 0 ? (
              <div
                aria-hidden="true"
                className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              >
                <div
                  className="bg-[var(--accent-win)]"
                  style={{ width: `${(s1.wins / s1Total) * 100}%` }}
                />
                <div
                  className="bg-[var(--accent-loss)]"
                  style={{ width: `${(s1.losses / s1Total) * 100}%` }}
                />
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {t("ผลงาน ต่อ/รอง ย้อนหลัง", "Handicap Track Record")}
            </p>
            <p className="font-mono-num mt-1.5 text-2xl font-bold text-[var(--accent-hdp)]">
              {sh.winRatePct !== null ? `${sh.winRatePct}%` : "—"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span
                data-grade="FULL_WIN"
                className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--grade-full-win)]"
              >
                {t(`ชนะเต็ม ${sh.fullWins}`, `FW ${sh.fullWins}`)}
              </span>
              <span
                data-grade="HALF_WIN"
                className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--grade-half-win-border)] bg-[var(--grade-half-win-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--grade-half-win)]"
              >
                {t(`ชนะครึ่ง ${sh.halfWins}`, `HW ${sh.halfWins}`)}
              </span>
              <span
                data-grade="PUSH"
                className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--grade-push-border)] bg-[var(--grade-push-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--grade-push)]"
              >
                {t(`เสมอ ${sh.pushes}`, `P ${sh.pushes}`)}
              </span>
              <span
                data-grade="HALF_LOSS"
                className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--grade-half-loss-border)] bg-[var(--grade-half-loss-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--grade-half-loss)]"
              >
                {t(`แพ้ครึ่ง ${sh.halfLosses}`, `HL ${sh.halfLosses}`)}
              </span>
              <span
                data-grade="FULL_LOSS"
                className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--grade-full-loss)]"
              >
                {t(`แพ้เต็ม ${sh.fullLosses}`, `FL ${sh.fullLosses}`)}
              </span>
            </div>
            {sh.settled > 0 ? (
              <div
                aria-hidden="true"
                className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              >
                <div
                  className="bg-[var(--grade-full-win-bar)]"
                  style={{ width: `${(sh.fullWins / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--grade-half-win-bar)]"
                  style={{ width: `${(sh.halfWins / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--grade-push-bar)]"
                  style={{ width: `${(sh.pushes / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--grade-half-loss-bar)]"
                  style={{ width: `${(sh.halfLosses / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--grade-full-loss-bar)]"
                  style={{ width: `${(sh.fullLosses / shTotal) * 100}%` }}
                />
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {t("รอเตะ / ล่วงหน้า 1–2 วัน", "Active & Upcoming Picks")}
            </p>
            <p className="font-mono-num mt-1.5 text-2xl font-bold text-[var(--ink-primary)]">
              {initialData.counts.upcomingAndToday}{" "}
              <span className="text-xs font-normal text-[var(--ink-muted)]">{t("คู่", "picks")}</span>
            </p>
            <p className="font-mono-num mt-1 text-xs text-[var(--ink-muted)]">
              {t(
                `ทั้งหมดในรอบ 7 วัน: ${initialData.counts.totalPicks} คู่`,
                `7-day total: ${initialData.counts.totalPicks} picks`
              )}
            </p>
          </div>
        </section>

        {/* Daily Handicap Step 3 / 4 / 5 Builder */}
        <HandicapStepCard
          dailySteps={initialData.dailySteps}
          stepHistory={initialData.stepHistory}
          onInspectMatchId={(matchId) => {
            const found =
              initialData.picks.find((p) => p.id === matchId) ??
              initialData.stepMatches?.[matchId];
            if (found) setSelectedPick(found);
          }}
        />

        {/* Paper-Trading Shadow Ledger (Point-in-Time Reconciliation) */}
        <ShadowLedgerCard ledger={ledger} />
        <LedgerAnalyticsCard
          summary={ledger.summary}
          loading={ledger.loading}
          failed={ledger.error === "load"}
          stale={ledger.isStale}
          refreshing={ledger.syncing}
          onRefresh={ledger.fetchLedger}
        />

        {/* Unified View Tabs + Market Filter + League Chips */}
        <section className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Time view">
              {[
                {
                  id: "ALL" as const,
                  th: `ทั้งหมด (${initialData.counts.totalPicks})`,
                  en: `All (${initialData.counts.totalPicks})`,
                },
                {
                  id: "UPCOMING" as const,
                  th: `วันนี้ & ล่วงหน้า (${initialData.counts.upcomingAndToday})`,
                  en: `Today & Ahead (${initialData.counts.upcomingAndToday})`,
                },
                {
                  id: "PAST" as const,
                  th: `ผลย้อนหลัง (${initialData.counts.pastSettled})`,
                  en: `Past Results (${initialData.counts.pastSettled})`,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={viewTab === tab.id}
                  onClick={() => setViewTab(tab.id)}
                  className={`touch-target rounded-lg px-3.5 text-xs font-semibold transition-[background-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    viewTab === tab.id
                      ? "bg-[var(--accent-pick)] text-white [&:hover]:opacity-95"
                      : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)]"
                  }`}
                >
                  {t(tab.th, tab.en)}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Market filter">
              {[
                { id: "ALL" as const, th: "ทุกตลาด", en: "All" },
                { id: "1X2" as const, th: "1X2", en: "1X2" },
                { id: "HDP" as const, th: "ต่อ/รอง", en: "Handicap" },
              ].map((mf) => (
                <button
                  key={mf.id}
                  type="button"
                  aria-pressed={marketFilter === mf.id}
                  onClick={() => setMarketFilter(mf.id)}
                  className={`touch-target rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    marketFilter === mf.id
                      ? "border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)] [&:hover]:opacity-95"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                  }`}
                >
                  {t(mf.th, mf.en)}
                </button>
              ))}
            </div>
          </div>

          {availableLeagues.length > 1 ? (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-[var(--border-hairline)] pt-2">
              <button
                type="button"
                aria-pressed={leagueFilter === "ALL"}
                onClick={() => setLeagueFilter("ALL")}
                className={`touch-target shrink-0 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  leagueFilter === "ALL"
                    ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] [&:hover]:opacity-95"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                }`}
              >
                {t("ทุกลีก", "All Leagues")}
              </button>
              {availableLeagues.map((lg) => (
                <button
                  key={lg.code}
                  type="button"
                  aria-pressed={leagueFilter === lg.code}
                  onClick={() => setLeagueFilter(lg.code)}
                  className={`touch-target shrink-0 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    leagueFilter === lg.code
                      ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] [&:hover]:opacity-95"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                  }`}
                >
                  {lang === "th" ? lg.nameTh : lg.nameEn}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {/* Grouped Picks List */}
        {groupedByDate.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="text-sm text-[var(--ink-secondary)]">
              {t("ยังไม่มีคู่ที่เข้าเกณฑ์คัดกรองในช่วงที่เลือก", "No recommended picks found in this view.")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([dateStr, items]) => (
              <section
                key={dateStr}
                className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-4 py-2.5">
                  <h2 className="font-mono-num text-xs font-bold text-[var(--ink-primary)]">
                    {dateStr === initialData.todayDate
                      ? `${dateStr} · ${t("วันนี้", "Today")}`
                      : dateStr}
                  </h2>
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    {items.length} {t("คู่", "picks")}
                  </span>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {items.map((m) => {
                    const isLive = m.status === "LIVE" || m.status === "HALFTIME";
                    const isFin = m.status === "FINISHED";
                    const v1 = m.verdict.verdict1x2;
                    const vh = m.verdict.verdictHandicap;
                    const pickTag = m.verdict.pickTag;
                    const showHighHit = pickTag === "HIGH_HIT" || pickTag === "BOTH";
                    const showValueEv = pickTag === "VALUE_EV" || pickTag === "BOTH";
                    const evPct = m.verdict.quant.valueEdge?.evPct;

                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedPick(m)}
                        className="group flex w-full flex-col gap-3 px-4 py-3.5 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                            <span className="font-semibold text-[var(--accent-pick)]">
                              {lang === "th" ? m.leagueNameTh : m.leagueNameEn}
                            </span>
                            <span>·</span>
                            <span className="font-mono-num">
                              {m.kickoffTimeBkk}
                              {m.isNextDayKickoff ? (
                                <span className="ml-0.5 font-bold text-[var(--accent-hdp)]">+1</span>
                              ) : null}
                            </span>
                            {isLive ? (
                              <span className="font-mono-num rounded bg-[var(--accent-live-bg)] px-1.5 py-0.5 font-bold text-[var(--accent-live)]">
                                {m.minuteDisplay}
                              </span>
                            ) : isFin ? (
                              <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[var(--ink-muted)]">
                                FT
                              </span>
                            ) : null}
                            {m.provenance === "LEDGER_FROZEN" ? (
                              <span
                                title={m.capturedAt ?? undefined}
                                className="inline-flex items-center gap-1 rounded border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--grade-full-win)]"
                              >
                                <Lock className="h-2.5 w-2.5" />
                                {t("บันทึกก่อนเตะ", "Pre-kickoff")}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                                {t("แคชคงที่", "Settled Cache")}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                              {m.homeName} <span className="text-[var(--ink-muted)]">vs</span> {m.awayName}
                            </p>
                            {m.homeScore !== null && m.awayScore !== null ? (
                              <span className="font-mono-num shrink-0 rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-bold text-[var(--ink-primary)]">
                                {m.homeScore} - {m.awayScore}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Show Dual Strategy Badges + picked markets (no SKIP pills) */}
                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                          {showHighHit ? (
                            <span
                              data-badge="picks-high-hit"
                              className="inline-flex items-center rounded-md border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-pick)]"
                            >
                              {t("เน้นชัวร์", "HIGH HIT")}
                            </span>
                          ) : null}

                          {showValueEv ? (
                            <span
                              data-badge="picks-value-ev"
                              className="font-mono-num inline-flex items-center rounded-md border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-hdp)]"
                            >
                              {typeof evPct === "number" ? `+EV ${evPct.toFixed(1)}%` : "+EV"}
                            </span>
                          ) : null}

                          {v1.status === "PICK" ? (
                            <div className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs">
                              <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-muted)]">
                                1X2
                              </span>
                              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                                {lang === "th" ? v1.labelTh : v1.labelEn}
                              </span>
                              {render1x2Badge(m.grade1x2, lang)}
                            </div>
                          ) : null}

                          {vh.status === "PICK" ? (
                            <div className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs">
                              <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-muted)]">
                                HDP
                              </span>
                              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                                {lang === "th" ? vh.labelTh : vh.labelEn}
                              </span>
                              {renderHdpBadge(m.gradeHandicap, lang)}
                            </div>
                          ) : null}

                          <ChevronRight className="hidden h-4 w-4 text-[var(--ink-muted)] opacity-60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 sm:inline-block" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Click-to-Inspect Drawer */}
      {selectedPick ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("แผงวิเคราะห์คู่บอล", "Match Quant Inspector")}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-2 sm:items-center sm:p-4"
          onClick={() => setSelectedPick(null)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <MatchInspectorPanel
              match={selectedPick}
              lang={lang}
              onClose={() => setSelectedPick(null)}
              isDrawer={true}
            />
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
