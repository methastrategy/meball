"use client";

import { ChevronDown, Star } from "lucide-react";
import React from "react";
import type { LiveMatchItem } from "@/lib/live/schedule";

interface MatchdayGroup {
  code: string;
  leagueName: string;
  picksCount: number;
  liveCount: number;
  items: LiveMatchItem[];
}

interface MatchdayTableProps {
  groups: MatchdayGroup[];
  lang: "th" | "en";
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  selectedMatchId: string | null;
  onSelectMatch: (match: LiveMatchItem) => void;
  collapsedLeagues: Record<string, boolean>;
  onToggleLeague: (code: string) => void;
  showVerdicts?: boolean;
}

function fmtLine(line: number): string {
  const rounded = Math.round(line * 4) / 4;
  if (Math.abs(rounded) < 1e-9) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

function renderKickoffCell(m: LiveMatchItem) {
  const isLive = m.status === "LIVE" || m.status === "HALFTIME";
  const isFin = m.status === "FINISHED";
  if (isLive) {
    return (
      <span className="font-mono-num inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-live)]">
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse bg-[var(--accent-live)]" />
        {m.minuteDisplay}
      </span>
    );
  }
  if (isFin) {
    return (
      <span className="font-mono-num whitespace-nowrap rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)]">
        FT
      </span>
    );
  }
  if (m.status === "POSTPONED") {
    return (
      <span className="font-mono-num whitespace-nowrap rounded-[2px] border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-hdp)]">
        PPD
      </span>
    );
  }
  return (
    <span className="font-mono-num inline-flex items-baseline gap-0.5 whitespace-nowrap text-xs font-semibold text-[var(--ink-secondary)]">
      <span>{m.kickoffTimeBkk}</span>
      {m.isNextDayKickoff ? (
        <span className="text-[9px] font-bold text-[var(--accent-hdp)]">+1</span>
      ) : null}
    </span>
  );
}

function renderOddsCell(m: LiveMatchItem, lang: "th" | "en") {
  const mo = m.marketOdds;
  const hasSpreadOdds =
    typeof mo?.spreadLine === "number" &&
    typeof mo?.spreadHomeOdds === "number" &&
    mo.spreadHomeOdds > 1.01 &&
    typeof mo?.spreadAwayOdds === "number" &&
    mo.spreadAwayOdds > 1.01;
  const hasOuOdds =
    typeof mo?.over25Odds === "number" &&
    mo.over25Odds > 1.01 &&
    typeof mo?.under25Odds === "number" &&
    mo.under25Odds > 1.01;

  const steam = m.steamHomeHdpPct;
  const hasSteam = typeof steam === "number" && Number.isFinite(steam) && Math.abs(steam) >= 0.5;

  if (!hasSpreadOdds && !hasOuOdds) {
    return (
      <span className="whitespace-nowrap text-[11px] font-medium text-[var(--ink-muted)]">
        {lang === "th" ? "รอราคาตลาด" : "Awaiting odds"}
      </span>
    );
  }

  return (
    <div className="font-mono-num flex flex-col items-center gap-0.5 whitespace-nowrap leading-tight">
      {hasSpreadOdds ? (
        <div className="flex items-center justify-center gap-1 text-[11px]">
          <span className="font-bold text-[var(--ink-primary)]">
            {fmtLine(mo!.spreadLine!)}
          </span>
          <span className="text-[var(--ink-secondary)]">
            {mo!.spreadHomeOdds!.toFixed(2)}/{mo!.spreadAwayOdds!.toFixed(2)}
          </span>
          {hasSteam ? (
            <span
              className={`text-[10px] font-bold ${
                steam! > 0 ? "text-[var(--steam-up)]" : "text-[var(--steam-down)]"
              }`}
              title={lang === "th" ? "ราคาไหลเทียบราคาเปิด" : "Steam vs opening"}
            >
              {steam! > 0 ? "▲" : "▼"}
              {Math.abs(steam!).toFixed(1)}%
            </span>
          ) : null}
        </div>
      ) : null}
      {hasOuOdds ? (
        <span className="text-[10px] text-[var(--ink-muted)]">
          O/U {mo!.over25Odds!.toFixed(2)}/{mo!.under25Odds!.toFixed(2)}
        </span>
      ) : null}
    </div>
  );
}

function renderVerdictBadges(m: LiveMatchItem, lang: "th" | "en", showVerdicts: boolean) {
  if (!showVerdicts) return null;
  const vHdp = m.verdict.verdictHandicap;
  const vOu = m.verdict.verdictOverUnder;
  const hq = m.verdict.quant.handicapQuant;
  const ouq = m.verdict.quant.overUnderQuant;
  const hasHdpPick = vHdp.status === "PICK";
  const hasOuPick = vOu?.status === "PICK";

  if (hasHdpPick || hasOuPick) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1">
        {hasHdpPick ? (
          <span className="font-mono-num inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-hdp)]">
            <span>{lang === "th" ? vHdp.labelTh : vHdp.labelEn}</span>
            {hq ? (
              <span className="text-[10px] opacity-85">
                {Math.round(hq.nonLossProb * 100)}%
              </span>
            ) : null}
          </span>
        ) : null}
        {hasOuPick ? (
          <span className="font-mono-num inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-pick)]">
            <span>{lang === "th" ? vOu!.labelTh : vOu!.labelEn}</span>
            {ouq ? (
              <span className="text-[10px] opacity-85">
                {Math.round(ouq.modelProb * 100)}%
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <span className="whitespace-nowrap text-[11px] font-medium text-[var(--ink-muted)]">
      {m.verdict.marketStatus === "AWAITING_ODDS"
        ? lang === "th"
          ? "รอราคาตลาด"
          : "Awaiting odds"
        : lang === "th"
          ? "ข้าม"
          : "Skip"}
    </span>
  );
}

export const MatchdayTable = React.memo(function MatchdayTable({
  groups,
  lang,
  isPinned,
  onTogglePin,
  selectedMatchId,
  onSelectMatch,
  collapsedLeagues,
  onToggleLeague,
  showVerdicts = true,
}: MatchdayTableProps) {
  return (
    <div className="min-w-0 space-y-2.5">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsedLeagues[group.code]);
        return (
          <section
            key={group.code}
            className="min-w-0 overflow-hidden rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
          >
            {/* League Header Bar */}
            <button
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() => onToggleLeague(group.code)}
              className="flex min-h-[44px] w-full items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-3 py-2 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-mono-num shrink-0 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-muted)]">
                  {group.code}
                </span>
                <h2 className="truncate text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                  {group.leagueName}
                </h2>
                {group.picksCount > 0 ? (
                  <span className="font-mono-num shrink-0 rounded-[2px] border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-hdp)]">
                    {group.picksCount} {lang === "th" ? "น่าเล่น" : "picks"}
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
              <>
                {/* Desktop / Tablet Fixed-Grid 6-Column Matchday Table */}
                <div className="hidden min-w-0 overflow-x-auto md:block">
                  <table className="w-full min-w-[780px] table-fixed border-collapse text-sm">
                    <colgroup>
                      <col className="w-[132px]" />
                      <col />
                      <col className="w-[82px]" />
                      <col />
                      <col className="w-[196px]" />
                      <col className="w-[192px]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                        <th scope="col" className="whitespace-nowrap px-3 py-2 text-left">
                          {lang === "th" ? "เวลา" : "Time"}
                        </th>
                        <th scope="col" className="whitespace-nowrap px-3 py-2 text-right">
                          {lang === "th" ? "เจ้าบ้าน" : "Home"}
                        </th>
                        <th scope="col" className="whitespace-nowrap px-2 py-2 text-center">
                          {lang === "th" ? "ผล" : "Score"}
                        </th>
                        <th scope="col" className="whitespace-nowrap px-3 py-2 text-left">
                          {lang === "th" ? "ทีมเยือน" : "Away"}
                        </th>
                        <th scope="col" className="whitespace-nowrap px-2 py-2 text-center">
                          {lang === "th" ? "ราคาบอล & ไหล" : "HDP / O/U Odds"}
                        </th>
                        <th scope="col" className="whitespace-nowrap px-3 py-2 text-right">
                          {lang === "th" ? "ทรรศนะ HDP/O/U" : "Verdict HDP/O/U"}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {group.items.map((m) => {
                        const isLive = m.status === "LIVE" || m.status === "HALFTIME";
                        const isSelected = selectedMatchId === m.id;
                        const pinned = isPinned(m.id);
                        const favHome = m.verdict.quant.favoriteSide === "HOME";
                        const favAway = m.verdict.quant.favoriteSide === "AWAY";
                        const hasScore = m.homeScore !== null && m.awayScore !== null;

                        return (
                          <tr
                            key={m.id}
                            data-match-row={m.id}
                            data-selected={isSelected ? "true" : "false"}
                            onClick={() => onSelectMatch(m)}
                            className={`cursor-pointer transition-colors duration-150 ${
                              isLive ? "live-edge-bar" : ""
                            } ${
                              isSelected
                                ? "bg-[var(--bg-elevated)]"
                                : "[&:hover]:bg-[var(--bg-elevated)]"
                            }`}
                          >
                            <td className="px-1.5 py-1.5 align-middle">
                              <div className="flex items-center justify-start gap-0.5">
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
                                  className={`touch-target shrink-0 rounded-[2px] transition-colors duration-150 ${
                                    pinned
                                      ? "text-[var(--accent-hdp)]"
                                      : "text-[var(--ink-muted)] opacity-60 [&:hover]:text-[var(--ink-primary)] [&:hover]:opacity-100"
                                  }`}
                                >
                                  <Star className={`h-3.5 w-3.5 ${pinned ? "fill-current" : ""}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectMatch(m);
                                  }}
                                  aria-label={
                                    lang === "th"
                                      ? `เปิดแผงวิเคราะห์ ${m.homeName} พบ ${m.awayName}`
                                      : `Inspect ${m.homeName} vs ${m.awayName}`
                                  }
                                  className="inline-flex min-h-[44px] flex-1 items-center justify-start px-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                                >
                                  {renderKickoffCell(m)}
                                </button>
                              </div>
                            </td>

                            <td className="px-3 py-1.5 text-right align-middle">
                              <div className="flex min-w-0 items-center justify-end gap-2">
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    favHome
                                      ? "text-[var(--accent-fav)]"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                  title={favHome ? (lang === "th" ? "ทีมต่อ" : "Favorite") : undefined}
                                >
                                  {m.homeName}
                                </span>
                                {m.homeLogo ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={m.homeLogo}
                                    alt=""
                                    className="h-4 w-4 shrink-0 object-contain"
                                  />
                                ) : null}
                              </div>
                            </td>

                            <td className="font-mono-num px-2 py-1.5 text-center align-middle">
                              {hasScore ? (
                                <span
                                  className={`inline-block rounded-[2px] border px-2 py-0.5 text-sm font-bold ${
                                    isLive
                                      ? "border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] text-[var(--accent-live)]"
                                      : "border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {m.homeScore} - {m.awayScore}
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-[var(--ink-muted)]">
                                  vs
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-1.5 text-left align-middle">
                              <div className="flex min-w-0 items-center justify-start gap-2">
                                {m.awayLogo ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={m.awayLogo}
                                    alt=""
                                    className="h-4 w-4 shrink-0 object-contain"
                                  />
                                ) : null}
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    favAway
                                      ? "text-[var(--accent-fav)]"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                  title={favAway ? (lang === "th" ? "ทีมต่อ" : "Favorite") : undefined}
                                >
                                  {m.awayName}
                                </span>
                              </div>
                            </td>

                            <td className="px-2 py-1.5 text-center align-middle">
                              {renderOddsCell(m, lang)}
                            </td>

                            <td className="px-3 py-1.5 text-right align-middle">
                              {renderVerdictBadges(m, lang, showVerdicts)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Responsive Stacked Match Rows (< md) */}
                <div className="divide-y divide-[var(--border-hairline)] md:hidden">
                  {group.items.map((m) => {
                    const isLive = m.status === "LIVE" || m.status === "HALFTIME";
                    const isSelected = selectedMatchId === m.id;
                    const pinned = isPinned(m.id);
                    const favHome = m.verdict.quant.favoriteSide === "HOME";
                    const favAway = m.verdict.quant.favoriteSide === "AWAY";
                    const hasScore = m.homeScore !== null && m.awayScore !== null;

                    return (
                      <div
                        key={`m-${m.id}`}
                        data-match-row={`m-${m.id}`}
                        data-selected={isSelected ? "true" : "false"}
                        className={`flex flex-col gap-1.5 px-3 py-2.5 ${
                          isLive ? "live-edge-bar" : ""
                        } ${isSelected ? "bg-[var(--bg-elevated)]" : ""}`}
                      >
                        <div className="flex items-center gap-1.5">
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
                            className={`touch-target shrink-0 rounded-[2px] ${
                              pinned ? "text-[var(--accent-hdp)]" : "text-[var(--ink-muted)]"
                            }`}
                          >
                            <Star className={`h-4 w-4 ${pinned ? "fill-current" : ""}`} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectMatch(m)}
                            aria-label={
                              lang === "th"
                                ? `เปิดแผงวิเคราะห์ ${m.homeName} พบ ${m.awayName}`
                                : `Inspect ${m.homeName} vs ${m.awayName}`
                            }
                            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <div className="w-16 shrink-0 text-left">{renderKickoffCell(m)}</div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    favHome
                                      ? "text-[var(--accent-fav)]"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {m.homeName}
                                </span>
                                {hasScore ? (
                                  <span
                                    className={`font-mono-num text-sm font-bold ${
                                      isLive ? "text-[var(--accent-live)]" : "text-[var(--ink-primary)]"
                                    }`}
                                  >
                                    {m.homeScore}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`truncate text-sm font-semibold ${
                                    favAway
                                      ? "text-[var(--accent-fav)]"
                                      : "text-[var(--ink-primary)]"
                                  }`}
                                >
                                  {m.awayName}
                                </span>
                                {hasScore ? (
                                  <span
                                    className={`font-mono-num text-sm font-bold ${
                                      isLive ? "text-[var(--accent-live)]" : "text-[var(--ink-primary)]"
                                    }`}
                                  >
                                    {m.awayScore}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pl-12">
                          <div className="text-left">{renderOddsCell(m, lang)}</div>
                          <div>{renderVerdictBadges(m, lang, showVerdicts)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          </section>
        );
      })}
    </div>
  );
});
