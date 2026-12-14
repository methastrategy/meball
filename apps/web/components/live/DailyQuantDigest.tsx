"use client";

import { Activity, ArrowRight, Filter, Sparkles } from "lucide-react";
import React from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";

interface DailyQuantDigestProps {
  data: LiveScheduleResponse;
  lang: "th" | "en";
  availableLeagues: Array<{ code: string; nameTh: string; nameEn: string }>;
  activeLeagueFilter: string;
  onSelectLeague: (code: string) => void;
  onSelectMatch: (match: LiveMatchItem) => void;
}

export function DailyQuantDigest({
  data,
  lang,
  availableLeagues,
  activeLeagueFilter,
  onSelectLeague,
  onSelectMatch,
}: DailyQuantDigestProps) {
  const topPicks = data.matches
    .filter((m) => m.verdict.isRecommended)
    .slice(0, 5);

  const liveMatches = data.matches
    .filter((m) => m.status === "LIVE" || m.status === "HALFTIME")
    .slice(0, 4);

  return (
    <aside
      aria-label={lang === "th" ? "สรุป Quant ประจำวัน" : "Daily Quant Digest"}
      className="space-y-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
        <div>
          <p className="font-display text-sm font-bold tracking-tight text-[var(--ink-primary)]">
            {lang === "th" ? "Quant Digest ประจำวัน" : "Daily Quant Digest"}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            {lang === "th"
              ? "คลิกที่คู่บอลด้านซ้ายเพื่อเปิด Quant Inspector"
              : "Select any match on the left to open the Quant Inspector"}
          </p>
        </div>
        <span className="font-mono-num rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
          {data.date}
        </span>
      </div>

      {/* 3-Metric Pulse Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            {lang === "th" ? "ทั้งหมด" : "Fixtures"}
          </p>
          <p className="font-mono-num mt-1 text-lg font-bold text-[var(--ink-primary)]">
            {data.counts.total}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-live)]">
            {lang === "th" ? "กำลังเตะ" : "Live"}
          </p>
          <p className="font-mono-num mt-1 text-lg font-bold text-[var(--accent-live)]">
            {data.counts.live}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-pick)]">
            {lang === "th" ? "น่าเชียร์" : "Picks"}
          </p>
          <p className="font-mono-num mt-1 text-lg font-bold text-[var(--accent-pick)]">
            {data.counts.picks}
          </p>
        </div>
      </div>

      {/* Live Pulse List */}
      {liveMatches.length > 0 ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-live)]">
            <Activity className="h-3.5 w-3.5" />
            <span>{lang === "th" ? "กำลังแข่งขันตอนนี้" : "Live Pulse"}</span>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {liveMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                <span className="truncate font-semibold text-[var(--ink-primary)]">
                  {m.homeShort} vs {m.awayShort}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono-num font-bold text-[var(--accent-live)]">
                    {m.homeScore ?? 0}-{m.awayScore ?? 0}
                  </span>
                  <span className="font-mono-num rounded bg-[var(--accent-live-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-live)]">
                    {m.minuteDisplay}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Top Recommended Picks */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-pick)]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{lang === "th" ? "คู่น่าเชียร์เด่นวันนี้" : "Top Quant Picks"}</span>
        </div>

        {topPicks.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-4 text-center text-xs text-[var(--ink-muted)]">
            {lang === "th"
              ? "ยังไม่มีคู่ที่ผ่านเกณฑ์ความมั่นใจสูงในวันนี้"
              : "No fixtures pass the high-confidence gate for this date."}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {topPicks.map((m) => {
              const p1x2 = m.verdict.quant?.probs1x2;
              const maxP = p1x2 ? Math.max(p1x2.home, p1x2.draw, p1x2.away) : null;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMatch(m)}
                  className="group flex min-h-[52px] w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {m.homeName} vs {m.awayName}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {m.verdict.verdict1x2.status === "PICK" ? (
                        <span className="rounded bg-[var(--accent-pick-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-pick)]">
                          {lang === "th" ? m.verdict.verdict1x2.labelTh : m.verdict.verdict1x2.labelEn}
                        </span>
                      ) : null}
                      {m.verdict.verdictHandicap.status === "PICK" ? (
                        <span className="rounded bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-hdp)]">
                          {lang === "th"
                            ? m.verdict.verdictHandicap.labelTh
                            : m.verdict.verdictHandicap.labelEn}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {maxP !== null ? (
                      <span className="font-mono-num text-[11px] font-bold text-[var(--ink-secondary)]">
                        {Math.round(maxP * 100)}%
                      </span>
                    ) : null}
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--ink-primary)]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick League Filter */}
      {availableLeagues.length > 0 ? (
        <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            <Filter className="h-3.5 w-3.5" />
            <span>{lang === "th" ? "กรองตามลีกด่วน" : "Quick League Filter"}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectLeague("ALL")}
              className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors duration-150 [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeLeagueFilter === "ALL"
                  ? "bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
                  : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
              }`}
            >
              {lang === "th" ? "ทุกลีก" : "All"}
            </button>
            {availableLeagues.map((lg) => (
              <button
                key={lg.code}
                type="button"
                onClick={() => onSelectLeague(lg.code)}
                className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors duration-150 [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  activeLeagueFilter === lg.code
                    ? "bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
                    : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
                }`}
              >
                {lang === "th" ? lg.nameTh : lg.nameEn}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
