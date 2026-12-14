"use client";

import { ChevronDown, RefreshCw, Search, Star, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";
import { useAppPreferences } from "./AppPreferencesProvider";
import { AppShell } from "./AppShell";
import { DailyQuantDigest } from "./DailyQuantDigest";
import { DateRollerStrip } from "./DateRollerStrip";
import { MatchInspectorPanel } from "./MatchInspectorPanel";
import { MatchRow } from "./MatchRow";
import { QuickSearchModal } from "./QuickSearchModal";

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
  const [leagueFilter, setLeagueFilter] = useState<string>("ALL");
  const [picksOnly, setPicksOnly] = useState<boolean>(false);
  const [showVerdicts, setShowVerdicts] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [quickSearchOpen, setQuickSearchOpen] = useState<boolean>(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchDate = useCallback(async (targetDate: string, force = false) => {
    setSelectedDate(targetDate);
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({ date: targetDate });
      if (force) qs.set("force", "1");
      const res = await fetch(`/api/v1/live/matches?${qs.toString()}`);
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

  // Global Ctrl+K / Cmd+K quick search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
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

  const selectedMatch = useMemo(
    () => (selectedMatchId ? data.matches.find((m) => m.id === selectedMatchId) ?? null : null),
    [data.matches, selectedMatchId]
  );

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
      if (picksOnly && !m.verdict.isRecommended && m.verdict.quant.valueEdge?.isPositiveEv !== true) return false;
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
    const groups = new Map<
      string,
      { leagueName: string; picksCount: number; liveCount: number; items: LiveMatchItem[] }
    >();
    for (const m of filteredMatches) {
      const existing = groups.get(m.leagueCode);
      const lname = lang === "th" ? m.leagueNameTh : m.leagueNameEn;
      const pickInc =
        m.verdict.isRecommended || m.verdict.quant.valueEdge?.isPositiveEv === true ? 1 : 0;
      const liveInc = m.status === "LIVE" || m.status === "HALFTIME" ? 1 : 0;
      if (existing) {
        existing.items.push(m);
        existing.picksCount += pickInc;
        existing.liveCount += liveInc;
      } else {
        groups.set(m.leagueCode, {
          leagueName: lname,
          picksCount: pickInc,
          liveCount: liveInc,
          items: [m],
        });
      }
    }
    return Array.from(groups.entries());
  }, [filteredMatches, lang]);

  const hasActiveFilters =
    statusFilter !== "ALL" || leagueFilter !== "ALL" || picksOnly || searchQuery.trim().length > 0;

  const resetFilters = useCallback(() => {
    setStatusFilter("ALL");
    setLeagueFilter("ALL");
    setPicksOnly(false);
    setSearchQuery("");
  }, []);

  const toggleLeague = useCallback((code: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [code]: !prev[code] }));
  }, []);

  const handleSelectMatch = useCallback((match: LiveMatchItem) => {
    setSelectedMatchId(match.id);
  }, []);

  return (
    <AppShell
      activeTab="matches"
      liveCount={data.counts.live}
      onLiveClick={() => setStatusFilter("LIVE")}
      onOpenSearch={() => setQuickSearchOpen(true)}
    >
      <div className="space-y-3.5">
        <h1 className="sr-only">
          {t("ตารางบอลสดและผลคัดกรองคู่บอล", "Live Football Schedule and Match Picks")}
        </h1>

        {/* Sticky Date & Filter Strip */}
        <div className="sticky top-[57px] z-20 space-y-2.5 bg-[var(--bg-canvas)] pb-1 pt-0.5">
          <DateRollerStrip
            selectedDate={selectedDate}
            todayDate={initialDates.today}
            yesterdayDate={initialDates.yesterday}
            tomorrowDate={initialDates.tomorrow}
            lang={lang}
            onSelectDate={(nextDate) => {
              setSelectedMatchId(null);
              void fetchDate(nextDate);
            }}
          />

          <section
            aria-label={t("แถบค้นหาและตัวกรอง", "Search and filters")}
            className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5"
          >
            {/* Row 1: Search + Picks-Only Switch + Verdicts Switch + Refresh */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={t("ค้นหาทีมหรือลีก", "Search team or league")}
                  placeholder={t("กรองทีม หรือ ลีก...", "Filter team or league...")}
                  className="h-11 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-9 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-pick)] focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={t("ล้างคำค้นหา", "Clear search")}
                    className="touch-target absolute right-0 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)] [&:active]:opacity-80"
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
                className={`touch-target gap-2 rounded-lg border px-3 text-xs font-semibold transition-[background-color,border-color,color,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  picksOnly
                    ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:border-[var(--border-strong)]"
                }`}
              >
                <span>{t("เฉพาะคู่น่าเชียร์", "Picks only")}</span>
                <span
                  className={`font-mono-num rounded px-1.5 py-0.5 text-[11px] font-bold ${
                    picksOnly
                      ? "bg-[var(--accent-pick)] text-white"
                      : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                  }`}
                >
                  {data.counts.picks}
                </span>
              </button>

              {/* Inline Verdicts / Odds Display Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={showVerdicts}
                onClick={() => setShowVerdicts((prev) => !prev)}
                className={`touch-target gap-2 rounded-lg border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 [&:hover]:border-[var(--border-strong)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  showVerdicts
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
                }`}
              >
                <span>{t("ทรรศนะ", "Verdicts")}</span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    showVerdicts ? "bg-[var(--accent-pick)]" : "bg-[var(--border-strong)]"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform duration-150 ${
                      showVerdicts ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>

              {/* Manual Refresh + Last Updated */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void fetchDate(selectedDate, true)}
                  disabled={loading}
                  aria-label={t("รีเฟรชข้อมูล", "Refresh matches")}
                  className="touch-target rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[border-color,color,transform] duration-150 [&:hover]:border-[var(--accent-pick-border)] [&:hover]:text-[var(--accent-pick)] [&:active]:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                </button>
                <span
                  className="font-mono-num hidden text-[11px] text-[var(--ink-muted)] xl:inline"
                  title={t("อัปเดตล่าสุด", "Last updated")}
                >
                  {formatBangkokTime(data.updatedAt)}
                </span>
              </div>
            </div>

            {/* Row 2: Single Horizontal Scrollable Status + League Chips */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Status filter">
                {[
                  { id: "ALL" as const, th: `ทั้งหมด (${data.counts.total})`, en: `All (${data.counts.total})` },
                  { id: "LIVE" as const, th: `กำลังเตะ (${data.counts.live})`, en: `Live (${data.counts.live})` },
                  {
                    id: "UPCOMING" as const,
                    th: `ยังไม่เตะ (${data.counts.upcoming})`,
                    en: `Upcoming (${data.counts.upcoming})`,
                  },
                  {
                    id: "FINISHED" as const,
                    th: `จบแล้ว (${data.counts.finished})`,
                    en: `Finished (${data.counts.finished})`,
                  },
                ].map((pill) => {
                  const active = statusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(pill.id)}
                      className={`touch-target shrink-0 rounded-full px-3 text-xs font-semibold transition-[background-color,border-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                        active
                          ? "bg-[var(--ink-primary)] text-[var(--bg-canvas)] [&:hover]:opacity-95"
                          : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                      }`}
                    >
                      {t(pill.th, pill.en)}
                    </button>
                  );
                })}
              </div>

              {availableLeagues.length > 1 ? (
                <>
                  <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-[var(--border-hairline)]" />
                  <div className="flex shrink-0 items-center gap-1" role="group" aria-label="League filter">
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
                    {availableLeagues.map((lg) => {
                      const active = leagueFilter === lg.code;
                      return (
                        <button
                          key={lg.code}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setLeagueFilter(lg.code)}
                          className={`touch-target shrink-0 rounded-lg px-3 text-xs font-medium transition-[background-color,border-color,color,opacity] duration-150 [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                            active
                              ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] [&:hover]:opacity-95"
                              : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                          }`}
                        >
                          {lang === "th" ? lg.nameTh : lg.nameEn}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </div>
          </section>
        </div>

        {/* Asymmetric Split-Pane Workstation Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(400px,460px)] lg:items-start">
          {/* LEFT PANE: Match Feed */}
          <div className="min-w-0 space-y-3.5">
            {/* Pinned Watchlist Section */}
            {!loading && !errorMsg && pinnedMatches.length > 0 ? (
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
                    className="touch-target rounded px-2 text-xs font-medium text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)] [&:active]:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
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
                      selected={selectedMatchId === m.id}
                      showVerdicts={showVerdicts}
                      onTogglePin={togglePin}
                      onSelect={handleSelectMatch}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {/* Match Feed / Surface States */}
            {loading ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                  />
                ))}
              </div>
            ) : errorMsg ? (
              <div className="rounded-xl border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-6 text-center">
                <p className="text-sm font-medium text-[var(--accent-live)]">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => void fetchDate(selectedDate, true)}
                  className="touch-target mt-3 rounded-lg border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-primary)] [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90"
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
                    className="touch-target mt-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--ink-primary)] [&:hover]:opacity-90 [&:active]:opacity-80"
                  >
                    {t("ล้างตัวกรองทั้งหมด", "Reset all filters")}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                {groupedByLeague.map(([code, group]) => {
                  const isCollapsed = Boolean(collapsedLeagues[code]);
                  return (
                    <section
                      key={code}
                      className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                    >
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleLeague(code)}
                        className="flex min-h-[44px] w-full items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-4 py-2 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono-num shrink-0 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-muted)]">
                            {code}
                          </span>
                          <h2 className="truncate text-xs font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                            {group.leagueName}
                          </h2>
                          {group.picksCount > 0 ? (
                            <span className="font-mono-num shrink-0 rounded bg-[var(--accent-pick-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-pick)]">
                              {group.picksCount} {t("น่าเชียร์", "picks")}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                            {group.liveCount > 0 ? (
                              <>
                                <span className="text-[var(--accent-live)]">{group.liveCount}</span>
                                <span>/{group.items.length}</span>
                              </>
                            ) : (
                              `${group.items.length}`
                            )}
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 text-[var(--ink-muted)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isCollapsed ? "-rotate-90" : "rotate-0"
                            }`}
                          />
                        </div>
                      </button>

                      {!isCollapsed ? (
                        <div className="divide-y divide-[var(--border-hairline)]">
                          {group.items.map((m) => (
                            <MatchRow
                              key={m.id}
                              match={m}
                              lang={lang}
                              pinned={isPinned(m.id)}
                              selected={selectedMatchId === m.id}
                              showVerdicts={showVerdicts}
                              onTogglePin={togglePin}
                              onSelect={handleSelectMatch}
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

          {/* RIGHT PANE: Sticky Match Inspector or Daily Quant Digest (Desktop lg+) */}
          <div className="hidden lg:sticky lg:top-[72px] lg:block">
            {selectedMatch ? (
              <MatchInspectorPanel
                match={selectedMatch}
                lang={lang}
                onClose={() => setSelectedMatchId(null)}
              />
            ) : (
              <DailyQuantDigest
                data={data}
                lang={lang}
                availableLeagues={availableLeagues}
                activeLeagueFilter={leagueFilter}
                onSelectLeague={setLeagueFilter}
                onSelectMatch={handleSelectMatch}
              />
            )}
          </div>
        </div>
      </div>

      {/* Mobile Slide-Over / Bottom Sheet Match Inspector (< lg) */}
      {selectedMatch ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("แผงวิเคราะห์คู่บอล", "Match Quant Inspector")}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-2 sm:p-4 lg:hidden"
          onClick={() => setSelectedMatchId(null)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <MatchInspectorPanel
              match={selectedMatch}
              lang={lang}
              onClose={() => setSelectedMatchId(null)}
              isDrawer={true}
            />
          </div>
        </div>
      ) : null}

      {/* Quick Search Modal (Ctrl+K) */}
      <QuickSearchModal
        open={quickSearchOpen}
        matches={data.matches}
        lang={lang}
        onClose={() => setQuickSearchOpen(false)}
        onSelectMatch={handleSelectMatch}
      />
    </AppShell>
  );
}
