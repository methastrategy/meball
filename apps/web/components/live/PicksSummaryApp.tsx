"use client";

import Link from "next/link";
import React, { useCallback, useMemo, useState } from "react";
import type { Grade1x2, GradeHdp, GradedPickItem, PicksSummaryResponse } from "@/lib/live/picks";

interface PicksSummaryAppProps {
  initialData: PicksSummaryResponse;
}

type ViewTab = "UPCOMING" | "PAST" | "ALL";
type MarketFilter = "ALL" | "1X2" | "HDP";

function render1x2Badge(grade: Grade1x2, lang: "th" | "en") {
  if (!grade) return null;
  if (grade === "WIN") {
    return (
      <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
        {lang === "th" ? "เข้าเป้า" : "Win"}
      </span>
    );
  }
  if (grade === "LOSS") {
    return (
      <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300">
        {lang === "th" ? "พลาด" : "Loss"}
      </span>
    );
  }
  return (
    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
      {lang === "th" ? "รอผล" : "Pending"}
    </span>
  );
}

function renderHdpBadge(grade: GradeHdp, lang: "th" | "en") {
  if (!grade) return null;
  const map: Record<Exclude<GradeHdp, null>, { cls: string; th: string; en: string }> = {
    FULL_WIN: { cls: "bg-emerald-500/20 text-emerald-300", th: "เข้าเต็ม", en: "Full Win" },
    HALF_WIN: { cls: "bg-emerald-500/15 text-emerald-200", th: "เข้าครึ่ง", en: "Half Win" },
    PUSH: { cls: "bg-amber-500/20 text-amber-200", th: "เจ๊า", en: "Push" },
    HALF_LOSS: { cls: "bg-rose-500/15 text-rose-200", th: "เสียครึ่ง", en: "Half Loss" },
    FULL_LOSS: { cls: "bg-rose-500/20 text-rose-300", th: "เสียเต็ม", en: "Full Loss" },
    PENDING: { cls: "bg-slate-800 text-slate-300", th: "รอผล", en: "Pending" },
  };
  const cfg = map[grade];
  return (
    <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${cfg.cls}`}>
      {lang === "th" ? cfg.th : cfg.en}
    </span>
  );
}

export function PicksSummaryApp({ initialData }: PicksSummaryAppProps) {
  const [lang, setLang] = useState<"th" | "en">("th");
  const [viewTab, setViewTab] = useState<ViewTab>("ALL");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("ALL");

  const t = useCallback((th: string, en: string) => (lang === "th" ? th : en), [lang]);

  const filteredPicks = useMemo(() => {
    return initialData.picks.filter((p) => {
      if (viewTab === "UPCOMING" && p.bucket !== "UPCOMING_OR_TODAY") return false;
      if (viewTab === "PAST" && p.bucket !== "PAST_SETTLED") return false;
      if (marketFilter === "1X2" && p.verdict.verdict1x2.status !== "PICK") return false;
      if (marketFilter === "HDP" && p.verdict.verdictHandicap.status !== "PICK") return false;
      return true;
    });
  }, [initialData.picks, viewTab, marketFilter]);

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

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100">
      {/* Clean Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="touch-target flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 font-mono text-xs font-extrabold text-emerald-400">
                mB
              </span>
              <div>
                <p className="text-base font-bold leading-tight tracking-tight text-slate-100">meBall</p>
                <p className="text-[11px] text-slate-400">
                  {t("ตารางบอลสด & ผลคัดกรอง", "Live Football & Match Picks")}
                </p>
              </div>
            </Link>
          </div>

          <nav aria-label="Main" className="order-3 flex w-full gap-1.5 border-t border-slate-800/60 pt-2 sm:order-2 sm:w-auto sm:border-t-0 sm:pt-0">
            <Link
              href="/"
              className="touch-target rounded-lg px-3 text-xs font-semibold text-slate-300 hover:bg-[#101726] hover:text-white"
            >
              {t("ตารางบอล", "Matches")}
            </Link>
            <Link
              href="/picks"
              className="touch-target rounded-lg border border-emerald-500/40 bg-[#121a2a] px-3 text-xs font-semibold text-emerald-300"
            >
              {t("สรุปทรรศนะ", "Picks")}
            </Link>
          </nav>

          <div className="order-2 flex items-center gap-2 sm:order-3">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === "th" ? "en" : "en" === prev ? "th" : "en"))}
              className="touch-target rounded-lg border border-slate-700/80 bg-[#101726] px-3 text-xs font-semibold text-slate-200 hover:border-emerald-500/40"
            >
              {lang === "th" ? "EN" : "TH"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-5 px-4 py-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">
            {t("สรุปผลงาน & ทรรศนะที่คัดให้", "Picks & Track Record")}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {t(
              "แสดงเฉพาะคู่ที่เครื่องมือคัดกรองให้เล่นเท่านั้น (ตัดคู่ที่ไม่น่าเล่นออกทั้งหมด) ทั้งผลย้อนหลัง วันนี้ และล่วงหน้า 1–2 วัน",
              "Shows only recommended picks (skipped matches excluded) across recent results, today, and 1–2 days ahead."
            )}
          </p>
        </div>

        {/* 3 Clean Summary Cards */}
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-4">
            <p className="text-xs font-medium text-slate-400">
              {t("ผลงาน 1X2 ย้อนหลัง", "1X2 Track Record")}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-400">
              {s1.winRatePct !== null ? `${s1.winRatePct}%` : "—"}
            </p>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-300">
              {t(`เข้าเป้า ${s1.wins} · พลาด ${s1.losses}`, `Win ${s1.wins} · Loss ${s1.losses}`)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-4">
            <p className="text-xs font-medium text-slate-400">
              {t("ผลงาน ต่อ/รอง ย้อนหลัง", "Handicap Track Record")}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-300">
              {sh.winRatePct !== null ? `${sh.winRatePct}%` : "—"}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-300">
              {t(
                `เต็ม ${sh.fullWins} · ครึ่ง ${sh.halfWins} · เจ๊า ${sh.pushes} · เสียครึ่ง ${sh.halfLosses} · เสีย ${sh.fullLosses}`,
                `FW ${sh.fullWins} · HW ${sh.halfWins} · P ${sh.pushes} · HL ${sh.halfLosses} · FL ${sh.fullLosses}`
              )}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-4">
            <p className="text-xs font-medium text-slate-400">
              {t("รอเตะ / ล่วงหน้า 1–2 วัน", "Active & Upcoming Picks")}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-100">
              {initialData.counts.upcomingAndToday}{" "}
              <span className="text-xs font-normal text-slate-400">{t("คู่", "picks")}</span>
            </p>
            <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
              {t(
                `ทั้งหมดในรอบ 7 วัน: ${initialData.counts.totalPicks} คู่`,
                `7-day total: ${initialData.counts.totalPicks} picks`
              )}
            </p>
          </div>
        </section>

        {/* View Tabs + Market Filter */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0d1320] p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "ALL" as const, th: `ทั้งหมด (${initialData.counts.totalPicks})`, en: `All (${initialData.counts.totalPicks})` },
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
                onClick={() => setViewTab(tab.id)}
                className={`touch-target rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  viewTab === tab.id
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-[#070b12] text-slate-300 hover:bg-[#141d30] hover:text-white"
                }`}
              >
                {t(tab.th, tab.en)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "ALL" as const, th: "ทุกตลาด", en: "All" },
              { id: "1X2" as const, th: "1X2", en: "1X2" },
              { id: "HDP" as const, th: "ต่อ/รอง", en: "Handicap" },
            ].map((mf) => (
              <button
                key={mf.id}
                type="button"
                onClick={() => setMarketFilter(mf.id)}
                className={`touch-target rounded-lg px-3 text-xs font-medium transition-colors ${
                  marketFilter === mf.id
                    ? "border border-emerald-500/40 bg-[#121a2a] text-emerald-300"
                    : "border border-slate-800 bg-[#070b12] text-slate-400 hover:text-slate-100"
                }`}
              >
                {t(mf.th, mf.en)}
              </button>
            ))}
          </div>
        </section>

        {/* Grouped Picks List */}
        {groupedByDate.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-8 text-center">
            <p className="text-sm text-slate-300">
              {t("ยังไม่มีคู่ที่เข้าเกณฑ์คัดกรองในช่วงที่เลือก", "No recommended picks found in this view.")}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([dateStr, items]) => (
              <section key={dateStr} className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d1320]">
                <div className="flex items-center justify-between border-b border-slate-800 bg-[#111827] px-4 py-2.5">
                  <h2 className="font-mono text-xs font-bold text-slate-200">
                    {dateStr === initialData.todayDate
                      ? `${dateStr} · ${t("วันนี้", "Today")}`
                      : dateStr}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-400">
                    {items.length} {t("คู่", "picks")}
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {items.map((m) => {
                    const isLive = m.status === "LIVE" || m.status === "HALFTIME";
                    const isFin = m.status === "FINISHED";
                    const v1 = m.verdict.verdict1x2;
                    const vh = m.verdict.verdictHandicap;

                    return (
                      <div
                        key={m.id}
                        className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span className="font-semibold text-emerald-400">
                              {lang === "th" ? m.leagueNameTh : m.leagueNameEn}
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">{m.kickoffTimeBkk}</span>
                            {isLive ? (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono font-bold text-rose-300">
                                {m.minuteDisplay}
                              </span>
                            ) : isFin ? (
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">
                                FT
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-3">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {m.homeName} <span className="text-slate-500">vs</span> {m.awayName}
                            </p>
                            {m.homeScore !== null && m.awayScore !== null ? (
                              <span className="shrink-0 rounded border border-slate-700 bg-[#070b12] px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-slate-100">
                                {m.homeScore} - {m.awayScore}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Show ONLY picked markets (no SKIP pills) */}
                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                          {v1.status === "PICK" ? (
                            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-1.5 text-xs">
                              <span className="font-semibold text-emerald-300">
                                1X2: {lang === "th" ? v1.labelTh : v1.labelEn}
                              </span>
                              {render1x2Badge(m.grade1x2, lang)}
                            </div>
                          ) : null}

                          {vh.status === "PICK" ? (
                            <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-1.5 text-xs">
                              <span className="font-semibold text-amber-200">
                                {t("ต่อ/รอง", "HDP")}: {lang === "th" ? vh.labelTh : vh.labelEn}
                              </span>
                              {renderHdpBadge(m.gradeHandicap, lang)}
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
    </div>
  );
}
