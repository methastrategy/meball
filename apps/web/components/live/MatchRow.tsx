"use client";

import { Star } from "lucide-react";
import React from "react";
import type { LiveMatchItem } from "@/lib/live/schedule";

interface MatchRowProps {
  match: LiveMatchItem;
  lang: "th" | "en";
  pinned: boolean;
  onTogglePin: (id: string) => void;
}

export function MatchRow({ match: m, lang, pinned, onTogglePin }: MatchRowProps) {
  const isLive = m.status === "LIVE" || m.status === "HALFTIME";
  const isFin = m.status === "FINISHED";
  const v1x2 = m.verdict.verdict1x2;
  const vHdp = m.verdict.verdictHandicap;
  const hasAnyPick = v1x2.status === "PICK" || vHdp.status === "PICK";

  const homeWon = isFin && m.homeScore !== null && m.awayScore !== null && m.homeScore > m.awayScore;
  const awayWon = isFin && m.homeScore !== null && m.awayScore !== null && m.awayScore > m.homeScore;

  return (
    <div
      className={`flex flex-col gap-2.5 px-3 py-3 transition-colors duration-150 hover:bg-[var(--bg-elevated)]/60 sm:flex-row sm:items-center sm:justify-between sm:px-4 ${
        hasAnyPick ? "" : "opacity-90"
      }`}
    >
      {/* Left: Pin + Time/Status + Teams + Score */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          type="button"
          aria-pressed={pinned}
          aria-label={
            pinned
              ? lang === "th"
                ? `เลิกติดตาม ${m.homeName} พบ ${m.awayName}`
                : `Unpin ${m.homeName} vs ${m.awayName}`
              : lang === "th"
                ? `ติดตาม ${m.homeName} พบ ${m.awayName}`
                : `Pin ${m.homeName} vs ${m.awayName}`
          }
          onClick={() => onTogglePin(m.id)}
          className={`touch-target shrink-0 rounded-lg transition-[color,opacity,transform] duration-150 hover:bg-[var(--bg-elevated)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            pinned ? "text-[var(--accent-hdp)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <Star className={`h-4 w-4 ${pinned ? "fill-current" : ""}`} />
        </button>

        {/* Time / Status Badge */}
        <div className="font-mono-num w-14 shrink-0 text-center text-xs">
          {isLive ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-live-bg)] px-2 py-1 font-bold text-[var(--accent-live)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-live)]" />
              {m.minuteDisplay}
            </span>
          ) : isFin ? (
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-1 font-semibold text-[var(--ink-muted)]">
              FT
            </span>
          ) : m.status === "POSTPONED" ? (
            <span className="rounded-md bg-[var(--accent-hdp-bg)] px-2 py-1 font-semibold text-[var(--accent-hdp)]">
              PPD
            </span>
          ) : (
            <span className="font-semibold text-[var(--ink-secondary)]">{m.kickoffTimeBkk}</span>
          )}
        </div>

        {/* Teams & Score */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {m.homeLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.homeLogo} alt="" className="h-4 w-4 shrink-0 object-contain" />
              ) : null}
              <span
                className={`truncate text-sm font-semibold ${
                  awayWon ? "text-[var(--ink-muted)]" : "text-[var(--ink-primary)]"
                }`}
              >
                {m.homeName}
              </span>
            </div>
            {m.homeScore !== null ? (
              <span
                className={`font-mono-num text-sm font-bold ${
                  isLive
                    ? "text-[var(--accent-live)]"
                    : awayWon
                      ? "text-[var(--ink-muted)]"
                      : "text-[var(--ink-primary)]"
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
              <span
                className={`truncate text-sm font-semibold ${
                  homeWon ? "text-[var(--ink-muted)]" : "text-[var(--ink-primary)]"
                }`}
              >
                {m.awayName}
              </span>
            </div>
            {m.awayScore !== null ? (
              <span
                className={`font-mono-num text-sm font-bold ${
                  isLive
                    ? "text-[var(--accent-live)]"
                    : homeWon
                      ? "text-[var(--ink-muted)]"
                      : "text-[var(--ink-primary)]"
                }`}
              >
                {m.awayScore}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Right: Smart Quiet-Skip Verdicts */}
      <div className="flex flex-wrap items-center gap-1.5 pl-11 sm:shrink-0 sm:justify-end sm:pl-0">
        {hasAnyPick ? (
          <>
            {v1x2.status === "PICK" ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-pick-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-pick)]">
                <span className="text-[10px] font-bold uppercase opacity-75">1X2</span>
                <span>{lang === "th" ? v1x2.labelTh : v1x2.labelEn}</span>
              </span>
            ) : null}
            {vHdp.status === "PICK" ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-hdp-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-hdp)]">
                <span className="text-[10px] font-bold uppercase opacity-75">
                  {lang === "th" ? "ต่อ/รอง" : "HDP"}
                </span>
                <span>{lang === "th" ? vHdp.labelTh : vHdp.labelEn}</span>
              </span>
            ) : null}
          </>
        ) : (
          <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)]">
            {lang === "th" ? "ไม่น่าเล่น" : "Skip"}
          </span>
        )}
      </div>
    </div>
  );
}
