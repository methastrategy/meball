"use client";

import { ChevronRight, Star } from "lucide-react";
import React from "react";
import type { LiveMatchItem } from "@/lib/live/schedule";

interface MatchRowProps {
  match: LiveMatchItem;
  lang: "th" | "en";
  pinned: boolean;
  selected?: boolean;
  showVerdicts?: boolean;
  onTogglePin: (id: string) => void;
  onSelect?: (match: LiveMatchItem) => void;
}

export function MatchRow({
  match: m,
  lang,
  pinned,
  selected = false,
  showVerdicts = true,
  onTogglePin,
  onSelect,
}: MatchRowProps) {
  const isLive = m.status === "LIVE" || m.status === "HALFTIME";
  const isFin = m.status === "FINISHED";
  const v1x2 = m.verdict.verdict1x2;
  const vHdp = m.verdict.verdictHandicap;
  const pickTag = m.verdict.pickTag;
  const showHighHit = pickTag === "HIGH_HIT" || pickTag === "BOTH";
  const showValueEv = pickTag === "VALUE_EV" || pickTag === "BOTH";
  const evPct = m.verdict.quant.valueEdge?.evPct;
  const hasAnyPick = v1x2.status === "PICK" || vHdp.status === "PICK" || showValueEv;

  const homeWon = isFin && m.homeScore !== null && m.awayScore !== null && m.homeScore > m.awayScore;
  const awayWon = isFin && m.homeScore !== null && m.awayScore !== null && m.awayScore > m.homeScore;

  return (
    <div
      data-match-row={m.id}
      data-selected={selected ? "true" : "false"}
      className={`group relative flex min-h-[52px] flex-col gap-2 px-3 py-2.5 transition-colors duration-150 sm:flex-row sm:items-center sm:justify-between sm:px-3.5 ${
        isLive ? "live-edge-bar" : ""
      } ${
        selected
          ? "bg-[var(--bg-elevated)] ring-1 ring-inset ring-[var(--accent-pick-border)]"
          : "[&:hover]:bg-[var(--bg-elevated)]"
      } ${hasAnyPick || selected ? "" : "opacity-[0.92]"}`}
    >
      {/* Left: Pin + Clickable Match Core (Time/Status + 2-Line Stacked Teams + Score) */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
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
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(m.id);
          }}
          className={`touch-target shrink-0 rounded-lg transition-[color,opacity,transform] duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            pinned ? "text-[var(--accent-hdp)]" : "text-[var(--ink-muted)] [&:hover]:text-[var(--ink-primary)]"
          }`}
        >
          <Star className={`h-4 w-4 ${pinned ? "fill-current" : ""}`} />
        </button>

        <button
          type="button"
          onClick={() => onSelect?.(m)}
          aria-label={
            lang === "th"
              ? `เปิดแผงวิเคราะห์ ${m.homeName} พบ ${m.awayName}`
              : `Inspect ${m.homeName} vs ${m.awayName}`
          }
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left transition-colors duration-150 [&:hover]:text-[var(--ink-primary)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        >
          {/* Time / Status Badge */}
          <div className="font-mono-num w-12 shrink-0 text-center text-xs">
            {isLive ? (
              <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-live-bg)] px-1.5 py-0.5 font-bold text-[var(--accent-live)]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-live)]" />
                {m.minuteDisplay}
              </span>
            ) : isFin ? (
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-semibold text-[var(--ink-muted)]">
                FT
              </span>
            ) : m.status === "POSTPONED" ? (
              <span className="rounded bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 font-semibold text-[var(--accent-hdp)]">
                PPD
              </span>
            ) : (
              <span className="font-semibold text-[var(--ink-secondary)]">{m.kickoffTimeBkk}</span>
            )}
          </div>

          {/* 2-Line Stacked Teams & Scores */}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {m.homeLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.homeLogo} alt="" className="h-4 w-4 shrink-0 object-contain" />
                ) : null}
                <span
                  className={`truncate text-sm font-semibold leading-snug ${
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
                  className={`truncate text-sm font-semibold leading-snug ${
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
        </button>
      </div>

      {/* Right: Optional Inline Verdicts (Dual Strategy Badges + 1X2 + HDP) & Inspect Indicator */}
      <div className="flex flex-wrap items-center gap-1.5 pl-11 sm:shrink-0 sm:justify-end sm:pl-0">
        {showVerdicts ? (
          hasAnyPick ? (
            <>
              {showHighHit ? (
                <span
                  data-badge="high-hit"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-pick)]"
                >
                  {lang === "th" ? "เน้นชัวร์" : "HIGH HIT"}
                </span>
              ) : null}
              {showValueEv ? (
                <span
                  data-badge="value-ev"
                  className="font-mono-num inline-flex items-center gap-1 rounded-md border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-hdp)]"
                >
                  {typeof evPct === "number" ? `+EV ${evPct.toFixed(1)}%` : "+EV"}
                </span>
              ) : null}
              {v1x2.status === "PICK" ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-pick-bg)] px-2 py-1 text-xs font-semibold text-[var(--accent-pick)]">
                  <span className="text-[10px] font-bold uppercase opacity-75">1X2</span>
                  <span>{lang === "th" ? v1x2.labelTh : v1x2.labelEn}</span>
                </span>
              ) : null}
              {vHdp.status === "PICK" ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-hdp-bg)] px-2 py-1 text-xs font-semibold text-[var(--accent-hdp)]">
                  <span className="text-[10px] font-bold uppercase opacity-75">
                    {lang === "th" ? "ต่อ/รอง" : "HDP"}
                  </span>
                  <span>{lang === "th" ? vHdp.labelTh : vHdp.labelEn}</span>
                </span>
              ) : null}
            </>
          ) : (
            <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
              {lang === "th" ? "ไม่น่าเล่น" : "Skip"}
            </span>
          )
        ) : null}

        <ChevronRight
          aria-hidden="true"
          className={`hidden h-4 w-4 transition-transform duration-150 sm:inline-block ${
            selected
              ? "translate-x-0.5 text-[var(--accent-pick)]"
              : "text-[var(--ink-muted)] opacity-50 group-hover:opacity-100"
          }`}
        />
      </div>
    </div>
  );
}
