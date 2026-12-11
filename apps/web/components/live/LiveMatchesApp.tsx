"use client";

import { CalendarDays, ChevronDown, RefreshCw, Search, Star, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";
import { isFixtureDate } from "@/lib/live/fixture-link";
import { useAppPreferences } from "./AppPreferencesProvider";
import { AppShell } from "./AppShell";
import { MatchDatePicker } from "./MatchDatePicker";
import { MatchRow } from "./MatchRow";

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

type StatusFilter = "ALL" | "LIVE" | "UPCOMING" | "FINISHED";

function formatBangkokTime(isoStr: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Bangkok",
    }).format(new Date(isoStr));
  } catch {
    return "--:--";
  }
}

export function LiveMatchesApp({ initialData, initialDates }: LiveMatchesAppProps) {
  const { lang, t, isPinned, togglePin, clearPinned } = useAppPreferences();
  const [data, setData] = useState<LiveScheduleResponse>(initialData);
  const [selectedDate, setSelectedDate] = useState<string>(initialData.date);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedLeague, setSelectedLeague] = useState<{ code: string; nameTh: string; nameEn: string }>();
  const leagueFilter = selectedLeague?.code ?? "ALL";
  const [picksOnly, setPicksOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const requestId = useRef(0);

  const fetchDate = useCallback(async (targetDate: string) => {
    if (!isFixtureDate(targetDate)) return;
    const id = ++requestId.current;
    setSelectedDate(targetDate);
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch(`/api/v1/live/matches?date=${encodeURIComponent(targetDate)}`);
      const json = await res.json();
      if (id !== requestId.current) return;
      if (!res.ok || json.error) {
        setLoadFailed(true);
      } else {
        setData(json as LiveScheduleResponse);
      }
    } catch {
      if (id === requestId.current) setLoadFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Auto-refresh every 60s when viewing Today and there are live or upcoming matches
  useEffect(() => {
    if (selectedDate !== initialDates.today) return;
    if (selectedDate !== data.date) return;
    if (data.counts.live === 0 && data.counts.upcoming === 0) return;
    const timer = setInterval(() => {
      void fetchDate(selectedDate);
    }, 60_000);
    return () => clearInterval(timer);
  }, [selectedDate, initialDates.today, data.date, data.counts.live, data.counts.upcoming, fetchDate]);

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
    const q = searchQuery.trim().toLowerCase();
    return data.matches.filter((m) => {
      if (leagueFilter !== "ALL" && m.leagueCode !== leagueFilter) return false;
      if (statusFilter === "LIVE" && m.status !== "LIVE" && m.status !== "HALFTIME") return false;
      if (statusFilter === "UPCOMING" && m.status !== "UPCOMING") return false;
      if (statusFilter === "FINISHED" && m.status !== "FINISHED") return false;
      if (picksOnly && !m.verdict.isRecommended) return false;
      if (q) {
        const hay = `${m.homeName} ${m.homeShort} ${m.awayName} ${m.awayShort} ${m.leagueNameTh} ${m.leagueNameEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.matches, leagueFilter, statusFilter, picksOnly, searchQuery]);

  const pinnedMatches = useMemo(
    () => filteredMatches.filter((m) => isPinned(m.id)),
    [filteredMatches, isPinned]
  );

  const groupedByLeague = useMemo(() => {
    const groups = new Map<string, { leagueName: string; picksCount: number; items: LiveMatchItem[] }>();
    for (const m of filteredMatches) {
      const existing = groups.get(m.leagueCode);
      const lname = lang === "th" ? m.leagueNameTh : m.leagueNameEn;
      const pickInc = m.verdict.isRecommended ? 1 : 0;
      if (existing) {
        existing.items.push(m);
        existing.picksCount += pickInc;
      } else {
        groups.set(m.leagueCode, { leagueName: lname, picksCount: pickInc, items: [m] });
      }
    }
    return Array.from(groups.entries());
  }, [filteredMatches, lang]);

  const hasActiveFilters =
    statusFilter !== "ALL" || leagueFilter !== "ALL" || picksOnly || searchQuery.trim().length > 0;

  const resetFilters = useCallback(() => {
    setStatusFilter("ALL");
    setSelectedLeague(undefined);
    setPicksOnly(false);
    setSearchQuery("");
  }, []);

  const toggleLeague = useCallback((code: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [code]: !prev[code] }));
  }, []);

  const hasSelectedSchedule = data.date === selectedDate;
  const stale = hasSelectedSchedule && loadFailed;
  const counts = hasSelectedSchedule ? data.counts : null;
  const dateLabel = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
    dateStyle: "full",
    timeZone: "Asia/Bangkok",
  }).format(new Date(`${selectedDate}T00:00:00+07:00`));

  function selectDate(date: string) {
    if (!isFixtureDate(date) || date === selectedDate) return;
    const url = new URL(window.location.href);
    if (date === initialDates.today) url.searchParams.delete("date");
    else url.searchParams.set("date", date);
    window.history.replaceState(null, "", url);
    void fetchDate(date);
  }

  return (
    <AppShell activeTab="matches" liveCount={counts?.live} onLiveClick={() => setStatusFilter("LIVE")}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:pt-4">
          <div>
            <h1 className="text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl">
              {t("ตารางบอลสด", "Football fixtures")}
            </h1>
            <p className="mt-1 flex items-center gap-2 text-sm text-[var(--ink-secondary)]">
              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--accent-pick)]" />
              <time dateTime={selectedDate}>{dateLabel}</time>
            </p>
          </div>
          {hasSelectedSchedule ? (
            <p className="flex items-center gap-2 text-xs text-[var(--ink-muted)] min-[370px]:flex-col min-[370px]:items-end min-[370px]:gap-0">
              {t("อัปเดตล่าสุด", "Last updated")}
              <time dateTime={data.updatedAt} className="font-mono-num text-[var(--ink-secondary)]">
                {formatBangkokTime(data.updatedAt)} ICT
              </time>
            </p>
          ) : null}
        </div>

        <MatchDatePicker
          selectedDate={selectedDate}
          todayDate={initialDates.today}
          yesterdayDate={initialDates.yesterday}
          tomorrowDate={initialDates.tomorrow}
          lang={lang}
          onSelectDate={selectDate}
        />

        {/* Compact 2-Row Control Toolbar */}
        <section
          aria-label={t("แถบค้นหาและตัวกรอง", "Search and filters")}
          className="sport-filters space-y-2"
        >
          <div className="contents">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t("ค้นหาทีมหรือลีก", "Search team or league")}
                placeholder={t("ค้นหาทีม หรือ ลีก...", "Search team or league...")}
                className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-9 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-pick)]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={t("ล้างคำค้นหา", "Clear search")}
                  className="touch-target absolute right-0 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] active:opacity-80"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            {/* 1-Click Picks-Only Toggle Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={picksOnly}
              onClick={() => setPicksOnly((prev) => !prev)}
              className={`touch-target order-3 gap-2 rounded-lg border px-3 sm:order-2 text-xs font-semibold transition-[background-color,border-color,color,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-95 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                picksOnly
                  ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <span>{t("เฉพาะคู่ที่ผ่านเกณฑ์", "Picks only")}</span>
              <span
                className={`font-mono-num rounded px-1.5 py-0.5 text-[11px] font-bold ${
                  picksOnly
                    ? "bg-[var(--accent-pick)] text-[var(--bg-canvas)]"
                    : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                }`}
              >
                {counts?.picks ?? "—"}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                  picksOnly ? "bg-[var(--accent-pick)]" : "bg-[var(--border-strong)]"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                    picksOnly ? "translate-x-4" : "translate-x-1"
                  }`}
                />
              </span>
            </button>

            <div className="order-2 sm:order-3">
              <button
                type="button"
                onClick={() => void fetchDate(selectedDate)}
                disabled={loading}
                aria-label={t("รีเฟรชข้อมูล", "Refresh matches")}
                className="touch-target rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[border-color,color,transform] duration-150 hover:border-[var(--accent-pick-border)] hover:text-[var(--accent-pick)] active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="contents">
            <div className="sport-status grid grid-cols-4 sm:flex-1" role="group" aria-label={t("สถานะการแข่งขัน", "Status filter")}>
              {[
                { id: "ALL" as const, th: "ทั้งหมด", en: "All", count: counts?.total },
                { id: "LIVE" as const, th: "กำลังเตะ", en: "Live", count: counts?.live },
                { id: "UPCOMING" as const, th: "ยังไม่เตะ", en: "Upcoming", count: counts?.upcoming },
                { id: "FINISHED" as const, th: "จบแล้ว", en: "Finished", count: counts?.finished },
              ].map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(pill.id)}
                    className={`touch-target flex-col gap-0.5 rounded-lg border py-1 sm:flex-row sm:gap-2 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {t(pill.th, pill.en)}
                    <span className="font-mono-num">{pill.count ?? "—"}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-0 sm:max-w-60">
              <select
                aria-label={t("กรองตามลีก", "Filter by league")}
                value={leagueFilter}
                onChange={(event) => {
                  const code = event.target.value;
                  setSelectedLeague(availableLeagues.find((league) => league.code === code) ??
                    (selectedLeague?.code === code ? selectedLeague : undefined));
                }}
                className="block min-h-11 w-full appearance-none truncate rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1 pl-3 pr-9 text-sm text-[var(--ink-secondary)]"
              >
                <option value="ALL">{t("ทุกลีก", "All leagues")}</option>
                {selectedLeague?.code === leagueFilter && !availableLeagues.some((league) => league.code === leagueFilter) ? (
                  <option value={selectedLeague.code}>{t(selectedLeague.nameTh, selectedLeague.nameEn)}</option>
                ) : null}
                {availableLeagues.map((league) => (
                  <option key={league.code} value={league.code}>{t(league.nameTh, league.nameEn)}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            </div>
          </div>
        </section>

        {/* Pinned Watchlist Section */}
        {stale ? (
          <p role="status" className="rounded-lg border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-4 py-3 text-sm text-[var(--accent-hdp)]">
            {t("รีเฟรชไม่สำเร็จ กำลังแสดงข้อมูลจากการอัปเดตครั้งล่าสุด", "Refresh failed. Showing the last loaded schedule.")}
          </p>
        ) : null}

        {hasSelectedSchedule && pinnedMatches.length > 0 ? (
          <section
            aria-label={t("คู่ที่ติดตาม", "Pinned matches")}
            className="overflow-hidden rounded-xl border border-[var(--accent-hdp-border)] bg-[var(--bg-surface)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--accent-hdp-bg)] px-4 py-2">
              <div className="flex items-center gap-2">
                <Star className="h-3.5 w-3.5 fill-current text-[var(--accent-hdp)]" />
                <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                  {t(`คู่ที่ติดตาม (${pinnedMatches.length})`, `Pinned (${pinnedMatches.length})`)}
                </h2>
              </div>
              <button
                type="button"
                onClick={clearPinned}
                className="touch-target rounded px-2 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                {t("ล้างหมุด", "Clear")}
              </button>
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {pinnedMatches.map((m) => (
                <MatchRow
                  key={`pinned-${m.id}`}
                  match={m}
                  lang={lang}
                  pinned={true}
                  onTogglePin={togglePin}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Match List / States */}
        {!hasSelectedSchedule && loading ? (
          <div className="space-y-3" role="status">
            <span className="sr-only">{t("กำลังโหลดตารางบอล", "Loading fixtures")}</span>
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : !hasSelectedSchedule && loadFailed ? (
          <div className="rounded-xl border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-6 text-center">
            <p role="alert" className="text-sm font-medium text-[var(--accent-live)]">
              {t("โหลดตารางบอลไม่สำเร็จ", "Unable to load fixtures")}
            </p>
            <button
              type="button"
              onClick={() => void fetchDate(selectedDate)}
              className="touch-target mt-3 rounded-lg border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] active:opacity-90"
            >
              {t("ลองใหม่", "Retry")}
            </button>
          </div>
        ) : groupedByLeague.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="text-sm font-medium text-[var(--ink-secondary)]">
              {hasActiveFilters
                ? t("ไม่พบคู่บอลที่ตรงกับตัวกรองหรือคำค้นหา", "No matches match your current filters.")
                : t("ไม่มีคู่แข่งขันในวันที่เลือก", "No matches scheduled for this date.")}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="touch-target mt-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--ink-primary)] hover:opacity-90 active:opacity-80"
              >
                {t("ล้างตัวกรองทั้งหมด", "Reset all filters")}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3.5">
            {groupedByLeague.map(([code, group]) => {
              const isCollapsed = Boolean(collapsedLeagues[code]);
              return (
                <section
                  key={code}
                  className="league-sheet overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                >
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleLeague(code)}
                    className="flex min-h-[44px] w-full items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-4 py-2 text-left transition-colors duration-150 hover:bg-[var(--bg-elevated)] active:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <h2 className="break-words text-sm font-bold text-[var(--ink-primary)]">
                        {group.leagueName}
                      </h2>
                      {group.picksCount > 0 ? (
                        <span className="font-mono-num shrink-0 rounded bg-[var(--accent-pick-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-pick)]">
                          {group.picksCount} {t("ผ่านเกณฑ์", "picks")}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {group.items.length} {t("คู่", "matches")}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-[var(--ink-muted)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </button>

                  {!isCollapsed ? (
                    <div className="sport-enter divide-y divide-[var(--border-hairline)]">
                      {group.items.map((m) => (
                        <MatchRow
                          key={m.id}
                          match={m}
                          lang={lang}
                          pinned={isPinned(m.id)}
                          onTogglePin={togglePin}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
