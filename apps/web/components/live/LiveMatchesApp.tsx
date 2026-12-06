"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";

interface LiveMatchesAppProps {
  initialData: LiveScheduleResponse;
  initialDates: {
    yesterday: string;
    today: string;
    tomorrow: string;
    plus2: string;
    plus3: string;
  };
}

type StatusFilter = "ALL" | "LIVE" | "UPCOMING" | "FINISHED" | "PICKS";

export function LiveMatchesApp({ initialData, initialDates }: LiveMatchesAppProps) {
  const [lang, setLang] = useState<"th" | "en">("th");
  const [data, setData] = useState<LiveScheduleResponse>(initialData);
  const [selectedDate, setSelectedDate] = useState<string>(initialData.date);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [leagueFilter, setLeagueFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = useCallback((th: string, en: string) => (lang === "th" ? th : en), [lang]);

  const fetchDate = useCallback(async (targetDate: string) => {
    setSelectedDate(targetDate);
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/live/matches?date=${encodeURIComponent(targetDate)}`);
      const json = await res.json();
      if (!res.ok || json.error) {
        setErrorMsg(json.error?.message ?? "Unable to load matches");
      } else {
        setData(json as LiveScheduleResponse);
      }
    } catch {
      setErrorMsg("Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-refresh every 60s when viewing Today and there are live or upcoming matches
  useEffect(() => {
    if (selectedDate !== initialDates.today) return;
    if (data.counts.live === 0 && data.counts.upcoming === 0) return;
    const timer = setInterval(() => {
      void fetchDate(selectedDate);
    }, 60_000);
    return () => clearInterval(timer);
  }, [selectedDate, initialDates.today, data.counts.live, data.counts.upcoming, fetchDate]);

  const dateTabs = [
    { key: initialDates.yesterday, labelTh: "เมื่อวาน", labelEn: "Yesterday" },
    { key: initialDates.today, labelTh: "วันนี้", labelEn: "Today" },
    { key: initialDates.tomorrow, labelTh: "พรุ่งนี้", labelEn: "Tomorrow" },
    { key: initialDates.plus2, labelTh: initialDates.plus2.slice(5), labelEn: initialDates.plus2.slice(5) },
    { key: initialDates.plus3, labelTh: initialDates.plus3.slice(5), labelEn: initialDates.plus3.slice(5) },
  ];

  const availableLeagues = useMemo(() => {
    const map = new Map<string, { code: string; nameTh: string; nameEn: string }>();
    for (const m of data.matches) {
      if (!map.has(m.leagueCode)) {
        map.set(m.leagueCode, { code: m.leagueCode, nameTh: m.leagueNameTh, nameEn: m.leagueNameEn });
      }
    }
    return Array.from(map.values());
  }, [data.matches]);

  const filteredMatches = useMemo(() => {
    return data.matches.filter((m) => {
      if (leagueFilter !== "ALL" && m.leagueCode !== leagueFilter) return false;
      if (statusFilter === "LIVE") return m.status === "LIVE" || m.status === "HALFTIME";
      if (statusFilter === "UPCOMING") return m.status === "UPCOMING";
      if (statusFilter === "FINISHED") return m.status === "FINISHED";
      if (statusFilter === "PICKS") return m.verdict.isRecommended;
      return true;
    });
  }, [data.matches, leagueFilter, statusFilter]);

  const groupedByLeague = useMemo(() => {
    const groups = new Map<string, { leagueName: string; items: LiveMatchItem[] }>();
    for (const m of filteredMatches) {
      const existing = groups.get(m.leagueCode);
      const lname = lang === "th" ? m.leagueNameTh : m.leagueNameEn;
      if (existing) {
        existing.items.push(m);
      } else {
        groups.set(m.leagueCode, { leagueName: lname, items: [m] });
      }
    }
    return Array.from(groups.entries());
  }, [filteredMatches, lang]);

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100">
      {/* Clean Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 font-mono text-xs font-extrabold text-emerald-400">
              mB
            </span>
            <div>
              <p className="text-base font-bold leading-tight tracking-tight text-slate-100">meBall</p>
              <p className="text-[11px] text-slate-400">
                {t("ตารางบอลสด & ผลคัดกรอง", "Live Football & Match Picks")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.counts.live > 0 ? (
              <button
                type="button"
                onClick={() => setStatusFilter("LIVE")}
                className="touch-target flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-950/40 px-3 text-xs font-semibold text-rose-300"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                LIVE {data.counts.live}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === "th" ? "en" : "th"))}
              className="touch-target rounded-lg border border-slate-700/80 bg-[#101726] px-3 text-xs font-semibold text-slate-200 hover:border-emerald-500/40"
            >
              {lang === "th" ? "EN" : "TH"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        {/* Date Tabs (Yesterday / Today / Tomorrow / +2 / +3 / Picker) */}
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0d1320] p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {dateTabs.map((tab) => {
              const active = selectedDate === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => void fetchDate(tab.key)}
                  className={`touch-target rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-[#070b12] text-slate-300 hover:bg-[#141d30] hover:text-white"
                  }`}
                >
                  {t(tab.labelTh, tab.labelEn)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label={t("เลือกวันที่", "Pick date")}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) void fetchDate(e.target.value);
              }}
              className="touch-target rounded-lg border border-slate-700 bg-[#070b12] px-2.5 font-mono text-xs text-slate-200"
            />
          </div>
        </section>

        {/* Status Filter Pills */}
        <section className="flex flex-wrap gap-1.5" role="group" aria-label="Status filter">
          {[
            { id: "ALL" as const, th: `ทั้งหมด (${data.counts.total})`, en: `All (${data.counts.total})` },
            { id: "LIVE" as const, th: `กำลังเตะ (${data.counts.live})`, en: `Live (${data.counts.live})` },
            { id: "UPCOMING" as const, th: `ยังไม่เตะ (${data.counts.upcoming})`, en: `Upcoming (${data.counts.upcoming})` },
            { id: "FINISHED" as const, th: `จบแล้ว (${data.counts.finished})`, en: `Finished (${data.counts.finished})` },
            { id: "PICKS" as const, th: `คู่น่าเชียร์ (${data.counts.picks})`, en: `Picks (${data.counts.picks})` },
          ].map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`touch-target rounded-full px-3.5 text-xs font-medium transition-colors ${
                  active
                    ? "border border-emerald-500/50 bg-emerald-950/50 text-emerald-300"
                    : "border border-slate-800 bg-[#0d1320] text-slate-400 hover:text-slate-100"
                }`}
              >
                {t(pill.th, pill.en)}
              </button>
            );
          })}
        </section>

        {/* League Filter Pills (only when multiple leagues exist) */}
        {availableLeagues.length > 1 ? (
          <section className="flex flex-wrap gap-1.5" role="group" aria-label="League filter">
            <button
              type="button"
              onClick={() => setLeagueFilter("ALL")}
              className={`touch-target rounded-lg px-3 text-xs font-medium transition-colors ${
                leagueFilter === "ALL"
                  ? "border border-slate-600 bg-[#151e31] text-slate-100"
                  : "border border-slate-800/80 bg-[#0a0f1a] text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("ทุกลีก", "All Leagues")}
            </button>
            {availableLeagues.map((lg) => (
              <button
                key={lg.code}
                type="button"
                onClick={() => setLeagueFilter(lg.code)}
                className={`touch-target rounded-lg px-3 text-xs font-medium transition-colors ${
                  leagueFilter === lg.code
                    ? "border border-slate-600 bg-[#151e31] text-slate-100"
                    : "border border-slate-800/80 bg-[#0a0f1a] text-slate-400 hover:text-slate-200"
                }`}
              >
                {lang === "th" ? lg.nameTh : lg.nameEn}
              </button>
            ))}
          </section>
        ) : null}

        {/* Match List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#0d1320]" />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-center">
            <p className="text-sm font-medium text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void fetchDate(selectedDate)}
              className="touch-target mt-3 rounded-lg bg-rose-500/20 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
            >
              {t("ลองใหม่", "Retry")}
            </button>
          </div>
        ) : groupedByLeague.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-8 text-center">
            <p className="text-sm font-medium text-slate-300">
              {t("ไม่มีคู่แข่งขันในตัวกรองที่เลือก", "No matches found for this date or filter.")}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedByLeague.map(([code, group]) => (
              <section key={code} className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d1320]">
                <div className="flex items-center justify-between border-b border-slate-800 bg-[#111827] px-4 py-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    {group.leagueName}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-500">
                    {group.items.length} {t("คู่", "matches")}
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {group.items.map((m) => {
                    const isLive = m.status === "LIVE" || m.status === "HALFTIME";
                    const isFin = m.status === "FINISHED";
                    const v1x2 = m.verdict.verdict1x2;
                    const vHdp = m.verdict.verdictHandicap;

                    return (
                      <div
                        key={m.id}
                        className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        {/* Left: Time/Status + Teams + Score */}
                        <div className="flex min-w-0 flex-1 items-center gap-3.5">
                          <div className="w-14 shrink-0 text-center font-mono text-xs tabular-nums">
                            {isLive ? (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-1 font-bold text-rose-300">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                                {m.minuteDisplay}
                              </span>
                            ) : isFin ? (
                              <span className="rounded bg-slate-800 px-2 py-1 font-semibold text-slate-300">
                                FT
                              </span>
                            ) : m.status === "POSTPONED" ? (
                              <span className="rounded bg-amber-950/60 px-2 py-1 text-amber-300">PPD</span>
                            ) : (
                              <span className="font-semibold text-slate-300">{m.kickoffTimeBkk}</span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                {m.homeLogo ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={m.homeLogo} alt="" className="h-4 w-4 shrink-0 object-contain" />
                                ) : null}
                                <span className="truncate text-sm font-semibold text-slate-100">
                                  {m.homeName}
                                </span>
                              </div>
                              {m.homeScore !== null ? (
                                <span
                                  className={`font-mono text-sm font-bold tabular-nums ${
                                    isLive ? "text-rose-300" : "text-slate-100"
                                  }`}
                                >
                                  {m.homeScore}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                {m.awayLogo ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={m.awayLogo} alt="" className="h-4 w-4 shrink-0 object-contain" />
                                ) : null}
                                <span className="truncate text-sm font-semibold text-slate-100">
                                  {m.awayName}
                                </span>
                              </div>
                              {m.awayScore !== null ? (
                                <span
                                  className={`font-mono text-sm font-bold tabular-nums ${
                                    isLive ? "text-rose-300" : "text-slate-100"
                                  }`}
                                >
                                  {m.awayScore}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Right: Simple 1X2 & Handicap Verdicts ONLY */}
                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                          <div
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              v1x2.status === "PICK"
                                ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-300"
                                : "border-slate-800 bg-[#070b12] text-slate-500"
                            }`}
                          >
                            <span className="mr-1.5 text-[10px] uppercase text-slate-400">1X2</span>
                            {lang === "th" ? v1x2.labelTh : v1x2.labelEn}
                          </div>

                          <div
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              vHdp.status === "PICK"
                                ? "border-amber-500/40 bg-amber-950/40 text-amber-200"
                                : "border-slate-800 bg-[#070b12] text-slate-500"
                            }`}
                          >
                            <span className="mr-1.5 text-[10px] uppercase text-slate-400">
                              {t("ต่อ/รอง", "HDP")}
                            </span>
                            {lang === "th" ? vHdp.labelTh : vHdp.labelEn}
                          </div>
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
