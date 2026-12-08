"use client";

import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Grade1x2, GradeHdp, GradedPickItem, PicksSummaryResponse } from "@/lib/live/picks";
import { useAppPreferences } from "./AppPreferencesProvider";
import { AppShell } from "./AppShell";

interface PicksSummaryAppProps {
  initialData: PicksSummaryResponse;
}

type ViewTab = "UPCOMING" | "PAST" | "ALL";
type MarketFilter = "ALL" | "1X2" | "HDP";

type DisplayGrade = Grade1x2 | GradeHdp;

function gradeTone(grade: DisplayGrade | undefined): string {
  switch (grade) {
    case "WIN":
    case "FULL_WIN": return "bg-[#166534] text-white";
    case "HALF_WIN": return "bg-[#bbf7d0] text-[#14532d]";
    case "LOSS":
    case "FULL_LOSS": return "bg-[#b91c1c] text-white";
    case "HALF_LOSS": return "bg-[#fecaca] text-[#7f1d1d]";
    default: return "bg-[var(--bg-elevated)] text-[var(--ink-secondary)]";
  }
}

function gradeLabel(grade: DisplayGrade | undefined, lang: "th" | "en", live: boolean): string {
  const labels: Record<Exclude<DisplayGrade, null>, [string, string]> = {
    WIN: ["ชนะ", "Win"],
    LOSS: ["แพ้", "Loss"],
    FULL_WIN: ["ชนะเต็ม", "Full win"],
    HALF_WIN: ["ชนะครึ่ง", "Half win"],
    PUSH: ["เจ๊า", "Push"],
    HALF_LOSS: ["แพ้ครึ่ง", "Half loss"],
    FULL_LOSS: ["แพ้เต็ม", "Full loss"],
    PENDING: ["รอผล", "Pending"],
  };
  const label = labels[grade ?? "PENDING"][lang === "th" ? 0 : 1];
  if (!live) return label;
  if (!grade || grade === "PENDING") return lang === "th" ? "รอสกอร์สด" : "Awaiting score";
  return lang === "th" ? `ณ ตอนนี้: ${label}` : `Live: ${label}`;
}

export function PicksSummaryApp({ initialData }: PicksSummaryAppProps) {
  const { lang, t } = useAppPreferences();
  const router = useRouter();
  const hasLive = initialData.picks.some(p => p.status === "LIVE" || p.status === "HALFTIME");
  useEffect(() => {
    if (!hasLive) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [hasLive, router]);
  const [viewTab, setViewTab] = useState<ViewTab>("ALL");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("ALL");
  const [leagueFilter, setLeagueFilter] = useState<string>("ALL");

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
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-2xl">
            {t("สรุปผลงาน & ทรรศนะที่คัดให้", "Picks & Track Record")}
          </h1>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t(
              "แสดงเฉพาะคู่ที่เครื่องมือคัดกรองให้เล่นเท่านั้น (ตัดคู่ที่ไม่น่าเล่นออกทั้งหมด) ทั้งผลย้อนหลัง วันนี้ และล่วงหน้า 1–2 วัน",
              "Shows only recommended picks (skipped matches excluded) across recent results, today, and 1–2 days ahead."
            )}
          </p>
        </div>

        <nav aria-label={t("เครื่องมือวิเคราะห์ขั้นสูง", "Advanced research")} className="flex flex-wrap gap-2">
          {[{href:"/today",label:t("พยากรณ์รายวัน","Daily forecasts")},{href:"/performance",label:t("ประสิทธิภาพโมเดล","Model performance")},{href:"/lab",label:"Research Lab"},{href:"/backtests",label:"Backtests"}].map(item => (
            <Link key={item.href} href={item.href} className="touch-target rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--brand-accent)]">{item.label}</Link>
          ))}
        </nav>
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
            <p className="font-mono-num mt-1 text-[11px] text-[var(--ink-secondary)]">
              {t(
                `เต็ม ${sh.fullWins} · ครึ่ง ${sh.halfWins} · เจ๊า ${sh.pushes} · เสียครึ่ง ${sh.halfLosses} · เสีย ${sh.fullLosses}`,
                `FW ${sh.fullWins} · HW ${sh.halfWins} · P ${sh.pushes} · HL ${sh.halfLosses} · FL ${sh.fullLosses}`
              )}
            </p>
            {sh.settled > 0 ? (
              <div
                aria-hidden="true"
                className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              >
                <div
                  className="bg-[var(--accent-win)]"
                  style={{ width: `${(sh.fullWins / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[#bbf7d0]"
                  style={{ width: `${(sh.halfWins / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--accent-hdp)]"
                  style={{ width: `${(sh.pushes / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[#fecaca]"
                  style={{ width: `${(sh.halfLosses / shTotal) * 100}%` }}
                />
                <div
                  className="bg-[var(--accent-loss)]"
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
                  className={`touch-target rounded-lg px-3.5 text-xs font-semibold transition-[background-color,color,opacity] duration-150 active:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    viewTab === tab.id
                      ? "bg-[var(--accent-pick)] text-white hover:opacity-95"
                      : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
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
                  className={`touch-target rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 active:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    marketFilter === mf.id
                      ? "border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)] hover:opacity-95"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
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
                className={`touch-target shrink-0 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 active:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  leagueFilter === "ALL"
                    ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:opacity-95"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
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
                  className={`touch-target shrink-0 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 active:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    leagueFilter === lg.code
                      ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:opacity-95"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {lang === "th" ? lg.nameTh : lg.nameEn}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <p className="text-xs text-[var(--ink-muted)]">{t("ผลระหว่างเกมเป็นสถานะตามสกอร์ล่าสุดของตัวเลือกที่แสดง ยังไม่รวมในสถิติย้อนหลัง", "Live grades reflect the current score and displayed pick; they are excluded from settled statistics.")}</p>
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
                    const g1 = isLive ? m.liveGrade1x2 : m.grade1x2;
                    const gh = isLive ? m.liveGradeHandicap : m.gradeHandicap;

                    return (
                      <div
                        key={m.id}
                        className="flex flex-col gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-[var(--bg-elevated)]/50 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                            <span className="font-semibold text-[var(--accent-pick)]">
                              {lang === "th" ? m.leagueNameTh : m.leagueNameEn}
                            </span>
                            <span>·</span>
                            <span className="font-mono-num">{m.kickoffTimeBkk}</span>
                            {isLive ? (
                              <span className="font-mono-num rounded bg-[var(--accent-live-bg)] px-1.5 py-0.5 font-bold text-[var(--accent-live)]">
                                {m.minuteDisplay}
                              </span>
                            ) : isFin ? (
                              <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[var(--ink-muted)]">
                                FT
                              </span>
                            ) : null}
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

                        {/* Show ONLY picked markets (no SKIP pills) */}
                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                          {v1.status === "PICK" ? (
                            <div className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${gradeTone(g1)}`}>
                              <span className="font-semibold">
                                1X2: {lang === "th" ? v1.labelTh : v1.labelEn}
                              </span>
                              <span className="border-l border-current pl-2 font-bold">{gradeLabel(g1, lang, isLive)}</span>
                            </div>
                          ) : null}

                          {vh.status === "PICK" ? (
                            <div className={`flex flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${gradeTone(gh)}`}>
                              <span className="font-semibold">
                                {t("ต่อ/รอง", "HDP")}: {lang === "th" ? vh.labelTh : vh.labelEn}
                              </span>
                              <span className="border-l border-current pl-2 font-bold">{gradeLabel(gh, lang, isLive)}</span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
