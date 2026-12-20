"use client";

import { AlertTriangle, BarChart3, ExternalLink, Grid3X3, RefreshCw, ShieldAlert, Users, X } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { LiveMatchDetailPayload } from "@/lib/live/matchDetail";
import type { LiveMatchItem } from "@/lib/live/schedule";

interface MatchInspectorPanelProps {
  match: LiveMatchItem;
  lang: "th" | "en";
  onClose: () => void;
  isDrawer?: boolean;
}

type InspectorTab = "QUANT" | "MATRIX" | "STATS" | "LINEUPS";

function fmtPct(v: number | null | undefined): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "-";
  return `${(v * 100).toFixed(1)}%`;
}

function fmtLine(line: number | null | undefined): string {
  if (typeof line !== "number" || !Number.isFinite(line)) return "-";
  return line > 0 ? `+${line}` : `${line}`;
}

function fmtBkkTime(isoStr: string | undefined): string {
  if (!isoStr) return "--:--";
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

export function MatchInspectorPanel({
  match,
  lang,
  onClose,
  isDrawer = false,
}: MatchInspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("QUANT");
  const [detail, setDetail] = useState<LiveMatchDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [bankroll, setBankroll] = useState<number>(1000);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("meball.bankroll");
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0) setBankroll(parsed);
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  const loadDetail = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setDetailLoading(true);
    setDetailError(null);
    try {
      const qs = new URLSearchParams({
        league: match.leagueCode,
        status: match.status,
      });
      const res = await fetch(`/api/v1/live/match/${encodeURIComponent(match.id)}?${qs.toString()}`, {
        signal: controller.signal,
      });
      const json = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || json.error) {
        setDetailError(json.error?.message ?? "Failed to fetch match summary");
      } else {
        setDetail(json as LiveMatchDetailPayload);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        return;
      }
      setDetailError(lang === "th" ? "ไม่สามารถเชื่อมต่อข้อมูลการแข่งขันได้" : "Network error loading match detail");
    } finally {
      if (!controller.signal.aborted) {
        setDetailLoading(false);
      }
    }
  }, [match.id, match.leagueCode, match.status, lang]);

  // Abort in-flight request and reset detail when switching matches or unmounting
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setDetail(null);
    setDetailError(null);
    setDetailLoading(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [match.id]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!isDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDrawer, onClose]);

  // Lazy-fetch ESPN summary when user opens Stats or Lineups tab
  useEffect(() => {
    if ((activeTab === "STATS" || activeTab === "LINEUPS") && !detail && !detailLoading && !detailError) {
      void loadDetail();
    }
  }, [activeTab, detail, detailLoading, detailError, loadDetail]);

  const q = match.verdict.quant;
  const steam = [
    { label: "1X2", value: match.steam1x2Pct },
    { label: "AH", value: match.steamHdpPct },
    { label: lang === "th" ? "AH เจ้าบ้าน" : "AH home", value: match.steamHomeHdpPct },
  ].filter((item) => typeof item.value === "number" && Number.isFinite(item.value));
  const hasDiagnostics = match.restDays !== undefined || steam.length > 0;
  const isLive = match.status === "LIVE" || match.status === "HALFTIME";

  const top3Scores = React.useMemo(() => {
    if (!q?.scoreMatrix6x6) return [];
    const list: Array<{ x: number; y: number; p: number }> = [];
    for (let x = 0; x < 6; x++) {
      for (let y = 0; y < 6; y++) {
        list.push({ x, y, p: q.scoreMatrix6x6[x]?.[y] ?? 0 });
      }
    }
    list.sort((a, b) => b.p - a.p);
    return list.slice(0, 3);
  }, [q?.scoreMatrix6x6]);

  const maxMatrixCell = top3Scores[0]?.p ?? 0.15;

  return (
    <section
      aria-label={lang === "th" ? "แผงวิเคราะห์คู่บอล" : "Match Quant Inspector"}
      className={`flex flex-col overflow-hidden rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
        isDrawer ? "max-h-[85vh] md:h-full md:max-h-full" : "max-h-[calc(100vh-88px)]"
      }`}
    >
      {/* Header */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-muted)] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-secondary)]">
              {match.leagueCode}
            </span>
            <span className="truncate text-xs font-medium text-[var(--ink-muted)]">
              {lang === "th" ? match.leagueNameTh : match.leagueNameEn}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Link
              href="/performance"
              title={lang === "th" ? "ดูสถิติและประวัติระบบ" : "System Stats & History"}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              <span>{lang === "th" ? "สถิติ" : "Stats"}</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === "th" ? "ปิดแผงวิเคราะห์" : "Close match inspector"}
              className="touch-target rounded-lg text-[var(--ink-muted)] transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scoreboard Banner */}
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex flex-col items-center gap-1 text-center">
            {match.homeLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={match.homeLogo} alt="" className="h-8 w-8 object-contain" />
            ) : null}
            <p className="line-clamp-2 text-xs font-bold text-[var(--ink-primary)]">{match.homeName}</p>
            {q?.homeElo !== null && q?.homeElo !== undefined ? (
              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                Elo {q.homeElo.toFixed(0)}
              </span>
            ) : null}
          </div>

          <div className="flex flex-col items-center gap-1 px-2">
            {match.homeScore !== null && match.awayScore !== null ? (
              <p
                className={`font-mono-num text-2xl font-bold tracking-tight ${
                  isLive ? "text-[var(--accent-live)]" : "text-[var(--ink-primary)]"
                }`}
              >
                {match.homeScore} - {match.awayScore}
              </p>
            ) : (
              <p className="font-mono-num text-lg font-bold text-[var(--ink-primary)]">
                {match.kickoffTimeBkk}
                {match.isNextDayKickoff ? (
                  <span className="ml-1 text-xs font-bold text-[var(--accent-hdp)]">+1</span>
                ) : null}
              </p>
            )}
            <span
              className={`font-mono-num rounded px-2 py-0.5 text-[10px] font-bold ${
                isLive
                  ? "bg-[var(--accent-live-bg)] text-[var(--accent-live)]"
                  : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
              }`}
            >
              {isLive ? match.minuteDisplay : match.status === "FINISHED" ? "FT" : match.dateBkk}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            {match.awayLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={match.awayLogo} alt="" className="h-8 w-8 object-contain" />
            ) : null}
            <p className="line-clamp-2 text-xs font-bold text-[var(--ink-primary)]">{match.awayName}</p>
            {q?.awayElo !== null && q?.awayElo !== undefined ? (
              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                Elo {q.awayElo.toFixed(0)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {hasDiagnostics && (
        <dl className="font-mono-num flex flex-wrap gap-2 border-b border-[var(--border-hairline)] px-4 py-2 text-xs text-[var(--ink-secondary)]">
          {match.restDays && (
            <div className="flex gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-1">
              <dt>{lang === "th" ? "พัก H/A" : "Rest H/A"}</dt>
              <dd>{match.restDays.home}/{match.restDays.away} {lang === "th" ? "วัน" : "days"}</dd>
            </div>
          )}
          {steam.map(({ label, value }) => value != null && (
            <div key={label} className="flex gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-1">
              <dt>{label} {lang === "th" ? "ราคาไหล" : "steam"}</dt>
              <dd>{value > 0 ? "+" : ""}{value.toFixed(2)} {lang === "th" ? "จุด %" : "pp"}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* 4 Inspector Tabs */}
      <div
        role="tablist"
        aria-label={lang === "th" ? "แท็บข้อมูลการแข่งขัน" : "Inspector tabs"}
        className="grid grid-cols-4 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1"
      >
        {(
          [
            { id: "QUANT", labelTh: "Quant", labelEn: "Quant", icon: BarChart3 },
            { id: "MATRIX", labelTh: "เมทริกซ์", labelEn: "Matrix", icon: Grid3X3 },
            { id: "STATS", labelTh: "สถิติ", labelEn: "Stats", icon: RefreshCw },
            { id: "LINEUPS", labelTh: "รายชื่อ", labelEn: "Lineups", icon: Users },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`touch-target rounded-lg px-2 text-xs font-semibold transition-colors duration-150 [&:hover]:text-[var(--ink-primary)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                active
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm ring-1 ring-[var(--border-strong)]"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {lang === "th" ? tab.labelTh : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* Tab Body (Scrollable) */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {activeTab === "QUANT" ? (
          !q || q.dataSource === "ABSTAIN" || !q.probs1x2 ? (
            <div className="rounded-lg border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] p-4 text-center">
              <ShieldAlert className="mx-auto h-6 w-6 text-[var(--accent-hdp)]" />
              <p className="mt-2 text-xs font-bold text-[var(--ink-primary)]">
                {lang === "th" ? "ABSTAIN · ข้อมูลไม่เพียงพอ" : "ABSTAIN · Insufficient Data"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                {lang === "th"
                  ? "ไม่มีทั้งค่า Elo ในคลังวิจัยและราคาตลาด 3-way จึงงดสร้างความน่าจะเป็นจำลอง"
                  : "Neither historical Elo nor 3-way market odds are available. No fabricated probabilities emitted."}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Active Verdicts & Dual Strategy Badges */}
              <div className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {match.verdict.verdictHandicap.status === "PICK" ? (
                      <span className="font-mono-num rounded-md border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-1 text-xs font-semibold text-[var(--accent-hdp)]">
                        {lang === "th"
                          ? match.verdict.verdictHandicap.labelTh
                          : match.verdict.verdictHandicap.labelEn}
                      </span>
                    ) : null}
                    {match.verdict.verdictOverUnder?.status === "PICK" ? (
                      <span className="font-mono-num rounded-md border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] px-2 py-1 text-xs font-semibold text-[var(--grade-full-win)]">
                        {lang === "th"
                          ? match.verdict.verdictOverUnder.labelTh
                          : match.verdict.verdictOverUnder.labelEn}
                      </span>
                    ) : null}
                    {match.verdict.verdictHandicap.status !== "PICK" &&
                    match.verdict.verdictOverUnder?.status !== "PICK" ? (
                      <span className="text-xs text-[var(--ink-muted)]">
                        {match.verdict.marketStatus === "AWAITING_ODDS"
                          ? lang === "th"
                            ? "รอราคาตลาดจริงจาก API"
                            : "Awaiting live market odds"
                          : lang === "th"
                            ? "ไม่มีคำแนะนำ HDP / O/U (ข้าม)"
                            : "No active HDP / O/U pick (Skip)"}
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono-num rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                    {q.dataSource}
                  </span>
                </div>

                {match.verdict.pickTag ? (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2">
                    {match.verdict.pickTag === "HIGH_HIT" || match.verdict.pickTag === "BOTH" ? (
                      <span
                        data-badge="inspector-high-hit"
                        className="inline-flex items-center rounded-md border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-pick)]"
                      >
                        {lang === "th" ? "เน้นชัวร์ · High Hit-Rate" : "HIGH HIT-RATE"}
                      </span>
                    ) : null}
                    {match.verdict.pickTag === "VALUE_EV" || match.verdict.pickTag === "BOTH" ? (
                      <span
                        data-badge="inspector-value-ev"
                        className="inline-flex items-center rounded-md border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--accent-hdp)]"
                      >
                        {lang === "th" ? "คุ้มค่าราคา · +EV Value" : "+EV VALUE"}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Betting Decision & Kelly Stake Card */}
              <div className="space-y-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--ink-primary)]">
                    {lang === "th" ? "สรุปเหตุผล & แนะนำเดินเงิน" : "Decision Rationale & Stake"}
                  </p>
                  <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-muted)]">
                    Decimal Odds
                  </span>
                </div>

                {/* Live Market Odds Strip (HDP & O/U 2.5 Only) */}
                {match.marketOdds ? (
                  <div className="font-mono-num grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5">
                      <p className="text-[9px] font-semibold uppercase text-[var(--ink-muted)]">
                        AH {fmtLine(match.marketOdds.spreadLine)}
                      </p>
                      <p className="mt-0.5 truncate font-semibold text-[var(--ink-primary)]">
                        {match.marketOdds.spreadHomeOdds && match.marketOdds.spreadAwayOdds
                          ? `${match.marketOdds.spreadHomeOdds.toFixed(2)} / ${match.marketOdds.spreadAwayOdds.toFixed(2)}`
                          : lang === "th"
                            ? "รอราคาตลาด"
                            : "Awaiting"}
                      </p>
                    </div>
                    <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5">
                      <p className="text-[9px] font-semibold uppercase text-[var(--ink-muted)]">O/U 2.5</p>
                      <p className="mt-0.5 truncate font-semibold text-[var(--ink-primary)]">
                        {match.marketOdds.over25Odds && match.marketOdds.under25Odds
                          ? `${match.marketOdds.over25Odds.toFixed(2)} / ${match.marketOdds.under25Odds.toFixed(2)}`
                          : lang === "th"
                            ? "รอราคาตลาด"
                            : "Awaiting"}
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* Decision Reasons */}
                {match.verdict.decisionReasons && match.verdict.decisionReasons.length > 0 ? (
                  <ul className="space-y-1 text-[11px]">
                    {match.verdict.decisionReasons.map((r) => (
                      <li
                        key={r.code}
                        className={`flex items-start gap-1.5 ${
                          r.tone === "WARNING"
                            ? "text-[var(--accent-hdp)]"
                            : r.tone === "POSITIVE"
                              ? "text-[var(--grade-full-win)]"
                              : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        <span className="mt-0.5">•</span>
                        <span>{lang === "th" ? r.labelTh : r.labelEn}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {/* Quarter-Kelly Stake Helper */}
                {match.verdict.kellySuggestion ? (
                  <div className="rounded-md border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[var(--accent-pick)]">
                          {lang === "th" ? "แนะนำ:" : "Play:"}{" "}
                          {lang === "th"
                            ? match.verdict.kellySuggestion.pickLabelTh
                            : match.verdict.kellySuggestion.pickLabelEn}{" "}
                          <span className="font-mono-num">
                            @{match.verdict.kellySuggestion.decimalOdds.toFixed(2)}
                          </span>
                        </p>
                        <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {lang === "th"
                            ? `Quarter-Kelly ${match.verdict.kellySuggestion.quarterKellyPct}% · แนะนำ ${match.verdict.kellySuggestion.suggestedUnits}u`
                            : `Quarter-Kelly ${match.verdict.kellySuggestion.quarterKellyPct}% · ${match.verdict.kellySuggestion.suggestedUnits}u`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="meball-bankroll-input"
                          className="text-[10px] font-semibold text-[var(--ink-muted)]"
                        >
                          {lang === "th" ? "ทุน:" : "Bank:"}
                        </label>
                        <input
                          id="meball-bankroll-input"
                          type="number"
                          min={100}
                          step={100}
                          value={bankroll}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setBankroll(v);
                            try {
                              window.localStorage.setItem("meball.bankroll", String(v));
                            } catch {
                              // ignore
                            }
                          }}
                          className="font-mono-num h-8 w-20 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-right text-xs font-semibold text-[var(--ink-primary)] focus:border-[var(--accent-pick)] focus:outline-none"
                        />
                      </div>
                    </div>
                    {bankroll > 0 ? (
                      <p className="font-mono-num mt-1.5 border-t border-[var(--accent-pick-border)] pt-1.5 text-[11px] font-semibold text-[var(--ink-primary)]">
                        {(() => {
                          const pct =
                            match.verdict.kellySuggestion!.quarterKellyPct > 0
                              ? match.verdict.kellySuggestion!.quarterKellyPct
                              : 1.0;
                          const stake = Math.round((bankroll * pct) / 100);
                          const profit = Math.round(
                            stake * (match.verdict.kellySuggestion!.decimalOdds - 1)
                          );
                          return lang === "th"
                            ? `ยอดแทงแนะนำ ~${stake.toLocaleString()} (${pct}%) · กำไรสุทธิหากเข้า +${profit.toLocaleString()}`
                            : `Suggested stake ~${stake.toLocaleString()} (${pct}%) · Est. profit +${profit.toLocaleString()}`;
                        })()}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Asian Handicap 5-Outcome Distribution */}
              {q.handicapQuant ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--ink-secondary)]">
                    <span>
                      {lang === "th"
                        ? `วิเคราะห์ราคาต่อรอง (${q.handicapQuant.side === "HOME" ? match.homeShort : match.awayShort} ${fmtLine(q.handicapQuant.line)})`
                        : `Handicap Breakdown (${q.handicapQuant.side === "HOME" ? match.homeShort : match.awayShort} ${fmtLine(q.handicapQuant.line)})`}
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-[var(--grade-full-win)]">
                      {lang === "th"
                        ? `ไม่เสียเต็ม ${Math.round(q.handicapQuant.nonLossProb * 100)}%`
                        : `Safe ${Math.round(q.handicapQuant.nonLossProb * 100)}%`}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                  >
                    <div className="bg-[var(--grade-full-win-bar)]" style={{ width: `${q.handicapQuant.pFullWin * 100}%` }} />
                    <div className="bg-[var(--grade-half-win-bar)]" style={{ width: `${q.handicapQuant.pHalfWin * 100}%` }} />
                    <div className="bg-[var(--grade-push-bar)]" style={{ width: `${q.handicapQuant.pPush * 100}%` }} />
                    <div className="bg-[var(--grade-half-loss-bar)]" style={{ width: `${q.handicapQuant.pHalfLoss * 100}%` }} />
                    <div className="bg-[var(--grade-full-loss-bar)]" style={{ width: `${q.handicapQuant.pFullLoss * 100}%` }} />
                  </div>
                  <div className="font-mono-num grid grid-cols-5 gap-1 text-center text-[10px]">
                    <div>
                      <span className="block text-[var(--grade-full-win)]">{lang === "th" ? "เต็ม" : "FW"}</span>
                      <span className="font-bold text-[var(--ink-primary)]">{fmtPct(q.handicapQuant.pFullWin)}</span>
                    </div>
                    <div>
                      <span className="block text-[var(--grade-half-win)]">{lang === "th" ? "ครึ่ง" : "HW"}</span>
                      <span className="font-bold text-[var(--ink-primary)]">{fmtPct(q.handicapQuant.pHalfWin)}</span>
                    </div>
                    <div>
                      <span className="block text-[var(--grade-push)]">{lang === "th" ? "เจ๊า" : "P"}</span>
                      <span className="font-bold text-[var(--ink-primary)]">{fmtPct(q.handicapQuant.pPush)}</span>
                    </div>
                    <div>
                      <span className="block text-[var(--grade-half-loss)]">{lang === "th" ? "เสีย½" : "HL"}</span>
                      <span className="font-bold text-[var(--ink-primary)]">{fmtPct(q.handicapQuant.pHalfLoss)}</span>
                    </div>
                    <div>
                      <span className="block text-[var(--grade-full-loss)]">{lang === "th" ? "เสีย" : "FL"}</span>
                      <span className="font-bold text-[var(--ink-primary)]">{fmtPct(q.handicapQuant.pFullLoss)}</span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Over / Under 2.5 Distribution */}
              {q.over25Prob !== null ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--ink-secondary)]">
                    <span>{lang === "th" ? "ความน่าจะเป็น สูง / ต่ำ 2.5" : "Over / Under 2.5 Distribution"}</span>
                    {q.overUnderQuant?.odds ? (
                      <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                        {q.overUnderQuant.side === "OVER_2_5" ? "Over" : "Under"} @{q.overUnderQuant.odds.toFixed(2)}
                        {q.overUnderQuant.evPct !== null ? ` · EV ${q.overUnderQuant.evPct >= 0 ? "+" : ""}${q.overUnderQuant.evPct}%` : ""}
                      </span>
                    ) : null}
                  </div>
                  <div className="font-mono-num flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[var(--accent-pick)]">
                      {lang === "th" ? "สูง 2.5" : "Over 2.5"} {fmtPct(q.over25Prob)}
                    </span>
                    <span className="font-semibold text-[var(--ink-secondary)]">
                      {lang === "th" ? "ต่ำ 2.5" : "Under 2.5"} {fmtPct(1 - q.over25Prob)}
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="bg-[var(--accent-pick)]"
                      style={{ width: `${Math.min(100, Math.max(2, q.over25Prob * 100))}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {/* Quant Key Metrics Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {lang === "th" ? "คาดการณ์ประตู (λ)" : "Expected Goals (λ)"}
                  </p>
                  <p className="font-mono-num mt-1 text-sm font-bold text-[var(--ink-primary)]">
                    {q.lambdaHome?.toFixed(2) ?? "-"} - {q.lambdaAway?.toFixed(2) ?? "-"}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {lang === "th" ? "Fair AHI Line" : "Fair AHI Line"}
                  </p>
                  <p className="font-mono-num mt-1 text-sm font-bold text-[var(--accent-hdp)]">
                    {fmtLine(q.fairAhiLine)}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Over 2.5
                  </p>
                  <p className="font-mono-num mt-1 text-sm font-bold text-[var(--ink-primary)]">
                    {fmtPct(q.over25Prob)}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    BTTS (Yes)
                  </p>
                  <p className="font-mono-num mt-1 text-sm font-bold text-[var(--ink-primary)]">
                    {fmtPct(q.bttsProb)}
                  </p>
                </div>
              </div>

              {/* Value Edge (+EV) Readout */}
              {q.valueEdge && q.valueEdge.bestSide ? (
                <div
                  className={`rounded-lg border p-3 ${
                    q.valueEdge.isPositiveEv
                      ? "border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                      {lang === "th" ? "ความได้เปรียบราคา (Value Edge)" : "Market Value Edge"}
                    </span>
                    {q.valueEdge.isPositiveEv ? (
                      <span className="font-mono-num rounded bg-[var(--accent-hdp)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        +EV VALUE
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {q.valueEdge.bestSide} @ {q.valueEdge.decimalOdds?.toFixed(2) ?? "-"}
                    </span>
                    <div className="font-mono-num flex items-center gap-2.5">
                      <span className="text-[var(--ink-muted)]">
                        Edge{" "}
                        <strong className="text-[var(--ink-primary)]">
                          {q.valueEdge.edgePct !== null
                            ? `${q.valueEdge.edgePct >= 0 ? "+" : ""}${q.valueEdge.edgePct.toFixed(2)}%`
                            : "-"}
                        </strong>
                      </span>
                      <span
                        className={
                          q.valueEdge.isPositiveEv
                            ? "font-bold text-[var(--accent-hdp)]"
                            : "font-semibold text-[var(--ink-secondary)]"
                        }
                      >
                        EV{" "}
                        {q.valueEdge.evPct !== null
                          ? `${q.valueEdge.evPct >= 0 ? "+" : ""}${q.valueEdge.evPct.toFixed(2)}%`
                          : "-"}
                      </span>
                    </div>
                  </div>
                  <p className="font-mono-num mt-1.5 text-[10px] text-[var(--ink-muted)]">
                    {lang === "th"
                      ? "เกณฑ์ +EV (15/85 OOS): EV ≥ 2.0% · Edge ≥ 1.0% · P ≥ 35%"
                      : "+EV Gate (15/85 OOS): EV ≥ 2.0% · Edge ≥ 1.0% · P ≥ 35%"}
                  </p>
                </div>
              ) : null}
            </div>
          )
        ) : activeTab === "MATRIX" ? (
          !q?.scoreMatrix6x6 ? (
            <div className="rounded-lg border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] p-4 text-center text-xs text-[var(--ink-secondary)]">
              {lang === "th"
                ? "ABSTAIN · ไม่มีข้อมูลเพียงพอสำหรับสร้าง Score Matrix 6×6"
                : "ABSTAIN · Insufficient data to compute 6×6 Score Matrix."}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Top 3 Exact Scores */}
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--ink-secondary)]">
                  {lang === "th" ? "สกอร์ที่มีโอกาสสูงสุด 3 อันดับ" : "Top 3 Exact Scores"}
                </p>
                <div className="flex items-center gap-1.5">
                  {top3Scores.map((s) => (
                    <span
                      key={`${s.x}-${s.y}`}
                      className="font-mono-num rounded bg-[var(--accent-pick-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-pick)]"
                    >
                      {s.x}-{s.y} ({(s.p * 100).toFixed(1)}%)
                    </span>
                  ))}
                </div>
              </div>

              {/* 6x6 Matrix Grid */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-center">
                  <thead>
                    <tr>
                      <th className="p-1 text-[10px] font-semibold text-[var(--ink-muted)]">
                        H \ A
                      </th>
                      {[0, 1, 2, 3, 4, 5].map((y) => (
                        <th key={y} className="font-mono-num p-1 text-[11px] font-bold text-[var(--ink-muted)]">
                          {y}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {q.scoreMatrix6x6.map((row, x) => (
                      <tr key={x}>
                        <th className="font-mono-num p-1 text-[11px] font-bold text-[var(--ink-muted)]">
                          {x}
                        </th>
                        {row.map((prob, y) => {
                          const intensity = maxMatrixCell > 0 ? Math.min(1, prob / maxMatrixCell) : 0;
                          const isTop = top3Scores.some((t) => t.x === x && t.y === y);
                          return (
                            <td key={y} className="p-0.5">
                              <div
                                className={`font-mono-num flex h-9 items-center justify-center rounded text-[11px] ${
                                  isTop
                                    ? "font-bold ring-1 ring-[var(--accent-pick)] text-[var(--ink-primary)]"
                                    : "text-[var(--ink-secondary)]"
                                }`}
                                style={{
                                  backgroundColor: `rgba(16, 185, 129, ${(0.04 + intensity * 0.34).toFixed(3)})`,
                                }}
                                title={`${match.homeShort} ${x} - ${y} ${match.awayShort}: ${(prob * 100).toFixed(2)}%`}
                              >
                                {(prob * 100).toFixed(1)}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-[var(--ink-muted)]">
                {lang === "th"
                  ? "หน่วย: เปอร์เซ็นต์ (%) จากการแจกแจง Dixon-Coles 9×9 (ปรับสมดุลช่วง 0-5 ประตู)"
                  : "Values in % from normalized Dixon-Coles bivariate Poisson distribution (0-5 goals slice)."}
              </p>
            </div>
          )
        ) : activeTab === "STATS" ? (
          detailLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
              ))}
            </div>
          ) : detailError ? (
            <div className="rounded-lg border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-4 text-center">
              <AlertTriangle className="mx-auto h-5 w-5 text-[var(--accent-live)]" />
              <p className="mt-1.5 text-xs font-medium text-[var(--accent-live)]">{detailError}</p>
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="touch-target mt-2 rounded-lg border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                {lang === "th" ? "ลองโหลดใหม่" : "Retry"}
              </button>
            </div>
          ) : !detail || detail.provider === "UNAVAILABLE" ? (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--ink-muted)]">
              {lang === "th"
                ? "ยังไม่มีสถิติสดจาก ESPN สำหรับคู่นี้"
                : "Live ESPN match statistics are unavailable for this fixture."}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Stale / Freshness Timestamp & Manual Refresh */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                <span className="font-mono-num">
                  {lang === "th"
                    ? `อัปเดต ${fmtBkkTime(detail.fetchedAt)} น. · ${detail.provider}`
                    : `Updated ${fmtBkkTime(detail.fetchedAt)} BKK · ${detail.provider}`}
                </span>
                <button
                  type="button"
                  onClick={() => void loadDetail()}
                  className="touch-target inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{lang === "th" ? "รีเฟรช" : "Refresh"}</span>
                </button>
              </div>

              {/* Venue & Officials */}
              {(detail.venue || detail.officials.length > 0) ? (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] text-[var(--ink-muted)]">
                  {detail.venue ? (
                    <p>
                      <span className="font-semibold text-[var(--ink-secondary)]">
                        {lang === "th" ? "สนาม: " : "Venue: "}
                      </span>
                      {detail.venue}
                    </p>
                  ) : null}
                  {detail.officials.length > 0 ? (
                    <p className="mt-0.5">
                      <span className="font-semibold text-[var(--ink-secondary)]">
                        {lang === "th" ? "ผู้ตัดสิน: " : "Referee: "}
                      </span>
                      {detail.officials[0]}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Team Stats Comparison */}
              {detail.statistics.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-[var(--ink-secondary)]">
                    {lang === "th" ? "สถิติการแข่งขัน" : "Match Statistics"}
                  </p>
                  {detail.statistics.map((st) => {
                    const h = st.homeNumeric ?? 0;
                    const a = st.awayNumeric ?? 0;
                    const tot = h + a;
                    const hPct = tot > 0 ? (h / tot) * 100 : 50;
                    return (
                      <div key={st.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono-num font-bold text-[var(--ink-primary)]">
                            {st.homeValue}
                          </span>
                          <span className="text-[11px] text-[var(--ink-muted)]">{st.label}</span>
                          <span className="font-mono-num font-bold text-[var(--ink-primary)]">
                            {st.awayValue}
                          </span>
                        </div>
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                          <div
                            className="h-full bg-[var(--accent-pick)]"
                            style={{ width: `${hPct}%` }}
                          />
                          <div
                            className="h-full bg-[var(--accent-hdp)]"
                            style={{ width: `${100 - hPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-center text-xs text-[var(--ink-muted)]">
                  {lang === "th" ? "ยังไม่มีสถิติการแข่งขัน" : "No match statistics recorded yet."}
                </p>
              )}

              {/* Key Events Timeline */}
              {detail.events.length > 0 ? (
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                  <p className="text-xs font-bold text-[var(--ink-secondary)]">
                    {lang === "th" ? "เหตุการณ์สำคัญ" : "Key Events"}
                  </p>
                  <div className="space-y-1.5">
                    {detail.events.slice(0, 14).map((ev, idx) => (
                      <div
                        key={`${ev.minute}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono-num w-10 shrink-0 font-bold text-[var(--ink-muted)]">
                          {ev.minute}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[var(--ink-primary)]">
                          {ev.player || ev.label}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            ev.type === "GOAL" || ev.type === "PENALTY"
                              ? "bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                              : ev.type === "RED_CARD"
                                ? "bg-[var(--accent-live-bg)] text-[var(--accent-live)]"
                                : ev.type === "YELLOW_CARD"
                                  ? "bg-[var(--accent-hdp-bg)] text-[var(--accent-hdp)]"
                                  : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                          }`}
                        >
                          {ev.type.replace("_", " ")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : (
          /* LINEUPS TAB */
          detailLoading ? (
            <div className="space-y-2.5" aria-busy="true">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
              ))}
            </div>
          ) : detailError ? (
            <div className="rounded-lg border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-4 text-center">
              <AlertTriangle className="mx-auto h-5 w-5 text-[var(--accent-live)]" />
              <p className="mt-1.5 text-xs font-medium text-[var(--accent-live)]">{detailError}</p>
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="touch-target mt-2 rounded-lg border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                {lang === "th" ? "ลองโหลดใหม่" : "Retry"}
              </button>
            </div>
          ) : !detail?.lineups.home && !detail?.lineups.away ? (
            <div className="space-y-2">
              {detail ? (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                  <span className="font-mono-num">
                    {lang === "th"
                      ? `อัปเดต ${fmtBkkTime(detail.fetchedAt)} น.`
                      : `Updated ${fmtBkkTime(detail.fetchedAt)} BKK`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadDetail()}
                    className="touch-target inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{lang === "th" ? "รีเฟรช" : "Refresh"}</span>
                  </button>
                </div>
              ) : null}
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--ink-muted)]">
                {lang === "th"
                  ? "ยังไม่มีประกาศรายชื่อผู้เล่น 11 ตัวจริง (ปกติประกาศ ~1 ชม. ก่อนแข่ง)"
                  : "Official starting lineups are not yet announced (typically published ~60m pre-kickoff)."}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                <span className="font-mono-num">
                  {lang === "th"
                    ? `อัปเดต ${fmtBkkTime(detail.fetchedAt)} น. · ${detail.provider}`
                    : `Updated ${fmtBkkTime(detail.fetchedAt)} BKK · ${detail.provider}`}
                </span>
                <button
                  type="button"
                  onClick={() => void loadDetail()}
                  className="touch-target inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors duration-150 [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{lang === "th" ? "รีเฟรช" : "Refresh"}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[detail.lineups.home, detail.lineups.away].map((lu, idx) =>
                  lu ? (
                    <div
                      key={idx}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                        <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                          {lu.teamName || (idx === 0 ? match.homeShort : match.awayShort)}
                        </p>
                        {lu.formation ? (
                          <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-pick)]">
                            {lu.formation}
                          </span>
                        ) : null}
                      </div>
                      <ul className="mt-2 space-y-1 text-xs">
                        {lu.starters.map((p, pIdx) => (
                          <li key={pIdx} className="flex items-center justify-between gap-2">
                            <span className="truncate text-[var(--ink-primary)]">
                              <span className="font-mono-num mr-1.5 text-[10px] text-[var(--ink-muted)]">
                                {p.jersey || "-"}
                              </span>
                              {p.name}
                            </span>
                            {p.position ? (
                              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                {p.position}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null
                )}
              </div>
            </div>
          )
        )}
      </div>
    </section>
  );
}
