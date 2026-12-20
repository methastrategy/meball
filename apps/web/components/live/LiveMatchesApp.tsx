"use client";

import { RefreshCw, Search, Star, X } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";
import type { DailyHandicapStepsResponse } from "@/lib/live/stepBuilder";
import type { StepLedgerSummary } from "@/lib/live/stepLedger";
import { useAppPreferences } from "./AppPreferencesProvider";
import { AppShell } from "./AppShell";
import { DateRollerStrip } from "./DateRollerStrip";
import { LoadingOverlay } from "./LoadingOverlay";
import { MatchdayTable } from "./MatchdayTable";
import { MatchInspectorPanel } from "./MatchInspectorPanel";
import { QuickSearchModal } from "./QuickSearchModal";
import { StepMatrixBanner } from "./StepMatrixBanner";

interface LiveMatchesAppProps {
  initialData: LiveScheduleResponse;
  initialDates: {
    yesterday: string;
    today: string;
    tomorrow: string;
    plus2: string;
    plus3: string;
  };
  initialDailySteps?: DailyHandicapStepsResponse;
  initialStepHistory?: StepLedgerSummary;
}

type StatusFilter = "ALL" | "LIVE" | "UPCOMING" | "FINISHED";

function formatBangkokTime(isoStr: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Bangkok",
    }).format(new Date(isoStr));
  } catch {
    return "--:--";
  }
}

export function LiveMatchesApp({
  initialData,
  initialDates,
  initialDailySteps,
  initialStepHistory,
}: LiveMatchesAppProps) {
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
  const dateCacheRef = useRef<Map<string, LiveScheduleResponse>>(
    new Map([[initialData.date, initialData]])
  );

  const fetchDate = useCallback(async (targetDate: string, force = false, silent = false) => {
    setSelectedDate(targetDate);
    setErrorMsg(null);

    if (!force && !silent) {
      const cached = dateCacheRef.current.get(targetDate);
      if (cached) {
        setData(cached);
        setLoading(false);
        return;
      }
    }

    if (!silent) setLoading(true);
    try {
      const qs = new URLSearchParams({ date: targetDate });
      if (force) qs.set("force", "1");
      const res = await fetch(`/api/v1/live/matches?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || json.error) {
        if (!silent) setErrorMsg(json.error?.message ?? "Unable to load matches");
      } else {
        const payload = json as LiveScheduleResponse;
        dateCacheRef.current.set(targetDate, payload);
        setData(payload);
      }
    } catch {
      if (!silent) setErrorMsg("Network error");
    } finally {
      if (!silent) setLoading(false);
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
      void fetchDate(selectedDate, true, true);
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
    const groups = new Map<
      string,
      { code: string; leagueName: string; picksCount: number; liveCount: number; items: LiveMatchItem[] }
    >();
    for (const m of filteredMatches) {
      const existing = groups.get(m.leagueCode);
      const lname = lang === "th" ? m.leagueNameTh : m.leagueNameEn;
      const pickInc = m.verdict.isRecommended ? 1 : 0;
      const liveInc = m.status === "LIVE" || m.status === "HALFTIME" ? 1 : 0;
      if (existing) {
        existing.items.push(m);
        existing.picksCount += pickInc;
        existing.liveCount += liveInc;
      } else {
        groups.set(m.leagueCode, {
          code: m.leagueCode,
          leagueName: lname,
          picksCount: pickInc,
          liveCount: liveInc,
          items: [m],
        });
      }
    }
    return Array.from(groups.values());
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

  const handleInspectMatchId = useCallback(
    (matchId: string) => {
      const found = data.matches.find((m) => m.id === matchId);
      if (found) setSelectedMatchId(found.id);
    },
    [data.matches]
  );

  return (
    <AppShell
      activeTab="matches"
      liveCount={data.counts.live}
      onLiveClick={() => setStatusFilter("LIVE")}
      onOpenSearch={() => setQuickSearchOpen(true)}
    >
      <div className="min-w-0 space-y-3.5">
        <h1 className="sr-only">
          {t(
            "ตารางบอลสด ราคาแฮนดิแคป สูง/ต่ำ และโพยสเต็ป",
            "Live Football Handicap, Over/Under, and Step Terminal"
          )}
        </h1>

        {/* Sticky on Desktop (md+), scrolls naturally on Mobile so matches get full screen height */}
        <div className="space-y-2 bg-[var(--bg-canvas)] pb-1 pt-0.5 md:sticky md:top-[57px] md:z-20 md:space-y-2.5">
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
            className="space-y-2 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2"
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
                  className="h-11 w-full rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-9 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-pick)] focus:outline-none"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label={t("ล้างคำค้นหา", "Clear search")}
                    className="touch-target absolute right-0 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {/* 1-Click Picks-Only Toggle Switch (HDP / O/U) */}
              <button
                type="button"
                role="switch"
                aria-checked={picksOnly}
                onClick={() => setPicksOnly((prev) => !prev)}
                className={`touch-target gap-1.5 rounded-[2px] border px-2.5 text-xs font-semibold transition-colors duration-150 ${
                  picksOnly
                    ? "border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] text-[var(--accent-hdp)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:border-[var(--border-strong)]"
                }`}
              >
                <span className="sm:hidden">{t("น่าเล่น", "Picks")}</span>
                <span className="hidden sm:inline">{t("เฉพาะคู่น่าเล่น (HDP/O/U)", "Picks only (HDP/O/U)")}</span>
                <span
                  className={`font-mono-num rounded-[2px] px-1.5 py-0.5 text-[11px] font-bold ${
                    picksOnly
                      ? "bg-[var(--accent-hdp)] text-[#0b0d11]"
                      : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                  }`}
                >
                  {data.counts.picks}
                </span>
              </button>

              {/* Inline Verdicts Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={showVerdicts}
                onClick={() => setShowVerdicts((prev) => !prev)}
                className={`touch-target gap-1.5 rounded-[2px] border px-2.5 text-xs font-semibold transition-colors duration-150 ${
                  showVerdicts
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
                }`}
              >
                <span>{t("ทรรศนะ", "Verdicts")}</span>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-[2px] transition-colors duration-150 ${
                    showVerdicts ? "bg-[var(--accent-pick)]" : "bg-[var(--border-strong)]"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-[1px] bg-white transition-transform duration-150 ${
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
                  className="touch-target rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:border-[var(--accent-pick-border)] [&:hover]:text-[var(--accent-pick)] disabled:opacity-50"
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

            {/* Row 2: Horizontal Scrollable Status + League Chips */}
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
                      className={`touch-target shrink-0 rounded-[2px] px-3 text-xs font-semibold transition-colors duration-150 ${
                        active
                          ? "bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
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
                      className={`touch-target shrink-0 rounded-[2px] px-3 text-xs font-medium transition-colors duration-150 ${
                        leagueFilter === "ALL"
                          ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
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
                          className={`touch-target shrink-0 rounded-[2px] px-3 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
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

        {/* Top Collapsible Step 2 / 3 / 4 / 5 Matrix (on Today view) */}
        {selectedDate === initialDates.today && initialDailySteps ? (
          <StepMatrixBanner
            dailySteps={initialDailySteps}
            stepHistory={initialStepHistory}
            lang={lang}
            onInspectMatchId={handleInspectMatchId}
          />
        ) : null}

        {/* Pinned Watchlist Section */}
        {!loading && !errorMsg && pinnedMatches.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-hdp)]">
                <Star className="h-3.5 w-3.5 fill-current" />
                <span>{t(`คู่ที่ติดตาม (${pinnedMatches.length})`, `Pinned (${pinnedMatches.length})`)}</span>
              </div>
              <button
                type="button"
                onClick={clearPinned}
                className="touch-target rounded px-2 text-xs font-medium text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
              >
                {t("ล้างหมุด", "Clear")}
              </button>
            </div>
            <MatchdayTable
              groups={[
                {
                  code: "PIN",
                  leagueName: t("รายการโปรดที่ปักหมุด", "Pinned Watchlist"),
                  picksCount: pinnedMatches.filter((m) => m.verdict.isRecommended).length,
                  liveCount: pinnedMatches.filter((m) => m.status === "LIVE" || m.status === "HALFTIME").length,
                  items: pinnedMatches,
                },
              ]}
              lang={lang}
              isPinned={isPinned}
              onTogglePin={togglePin}
              selectedMatchId={selectedMatchId}
              onSelectMatch={handleSelectMatch}
              collapsedLeagues={{}}
              onToggleLeague={() => undefined}
              showVerdicts={showVerdicts}
            />
          </div>
        ) : null}

        {/* Full-Width 6-Column Matchday Table / Surface States */}
        {loading ? (
          <div className="space-y-3" aria-busy="true">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : errorMsg ? (
          <div className="rounded-none border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-6 text-center">
            <p className="text-sm font-medium text-[var(--accent-live)]">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void fetchDate(selectedDate, true)}
              className="touch-target mt-3 rounded-[2px] border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-primary)]"
            >
              {t("ลองใหม่", "Retry")}
            </button>
          </div>
        ) : groupedByLeague.length === 0 ? (
          <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="text-sm font-medium text-[var(--ink-secondary)]">
              {hasActiveFilters
                ? t("ไม่พบคู่บอลที่ตรงกับตัวกรองหรือคำค้นหา", "No matches match your current filters.")
                : t("ไม่มีคู่แข่งขันในวันที่เลือก", "No matches scheduled for this date.")}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="touch-target mt-3 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {t("ล้างตัวกรองทั้งหมด", "Reset all filters")}
              </button>
            ) : null}
          </div>
        ) : (
          <MatchdayTable
            groups={groupedByLeague}
            lang={lang}
            isPinned={isPinned}
            onTogglePin={togglePin}
            selectedMatchId={selectedMatchId}
            onSelectMatch={handleSelectMatch}
            collapsedLeagues={collapsedLeagues}
            onToggleLeague={toggleLeague}
            showVerdicts={showVerdicts}
          />
        )}
      </div>

      {/* Unified Right Slide-Over Quant Drawer (Desktop 460px / Mobile Sheet) */}
      {selectedMatch ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("แผงวิเคราะห์คู่บอล", "Match Quant Inspector")}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-2 sm:p-4 md:items-stretch md:justify-end md:p-0"
          onClick={() => setSelectedMatchId(null)}
        >
          <div
            className="w-full max-w-lg md:h-full md:w-[460px] md:max-w-[460px]"
            onClick={(e) => e.stopPropagation()}
          >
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

      {/* Centered Loading Spinner Overlay for uncached date switches & force refresh */}
      <LoadingOverlay
        visible={loading}
        lang={lang}
        labelTh="กำลังโหลดตารางบอล..."
        labelEn="Loading fixtures..."
      />
    </AppShell>
  );
}
