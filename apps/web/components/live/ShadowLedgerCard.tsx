"use client";

import { AlertTriangle, BookOpenCheck, Clock, RefreshCw, ShieldAlert } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PaperLedgerSummary } from "@/lib/live/ledger";
import type { GradeHdp } from "@/lib/live/picks";
import { useAppPreferences } from "./AppPreferencesProvider";

interface SyncFeedback {
  captured: number;
  skippedExisting: number;
  settled: number;
}

function fmtSignedPct(v: number | null | undefined): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function fmtMetric(v: number | null | undefined, digits = 4): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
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

function renderLedgerHdpBadge(grade: GradeHdp, lang: "th" | "en") {
  if (!grade || grade === "PENDING") return null;
  const map: Record<Exclude<GradeHdp, null | "PENDING">, { cls: string; th: string; en: string }> = {
    FULL_WIN: {
      cls: "border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] text-[var(--grade-full-win)]",
      th: "ชนะเต็ม",
      en: "Full Win",
    },
    HALF_WIN: {
      cls: "border border-[var(--grade-half-win-border)] bg-[var(--grade-half-win-bg)] text-[var(--grade-half-win)]",
      th: "ชนะครึ่ง",
      en: "Half Win",
    },
    PUSH: {
      cls: "border border-[var(--grade-push-border)] bg-[var(--grade-push-bg)] text-[var(--grade-push)]",
      th: "เสมอ",
      en: "Push",
    },
    HALF_LOSS: {
      cls: "border border-[var(--grade-half-loss-border)] bg-[var(--grade-half-loss-bg)] text-[var(--grade-half-loss)]",
      th: "แพ้ครึ่ง",
      en: "Half Loss",
    },
    FULL_LOSS: {
      cls: "border border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] text-[var(--grade-full-loss)]",
      th: "แพ้เต็ม",
      en: "Full Loss",
    },
  };
  const cfg = map[grade];
  return (
    <span className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${cfg.cls}`}>
      HDP {lang === "th" ? cfg.th : cfg.en}
    </span>
  );
}

export function usePaperLedger() {
  const [summary, setSummary] = useState<PaperLedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<"load" | "sync" | null>(null);
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const initialReadStarted = useRef(false);

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/live/ledger", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as PaperLedgerSummary;
      setSummary(data);
    } catch {
      setError("load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialReadStarted.current) {
      initialReadStarted.current = true;
      void fetchLedger();
    }
  }, [fetchLedger]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/live/ledger", {
        method: "POST",
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = (await res.json()) as {
        capture?: { captured: number; skippedExisting: number };
        reconcile?: { settled: number };
        summary?: PaperLedgerSummary;
      };
      if (payload.summary) {
        setSummary(payload.summary);
      }
      setFeedback({
        captured: payload.capture?.captured ?? 0,
        skippedExisting: payload.capture?.skippedExisting ?? 0,
        settled: payload.reconcile?.settled ?? 0,
      });
    } catch {
      setError("sync");
    } finally {
      setSyncing(false);
    }
  }, []);

  const isStale = React.useMemo(() => {
    if (!summary || summary.totalCaptured === 0) return false;
    const nowMs = Date.now();
    const ageMs = nowMs - new Date(summary.updatedAt).getTime();
    if (Number.isFinite(ageMs) && ageMs > 60 * 60 * 1000) return true;
    // Also flag stale if any pending pick kicked off > 3h ago without reconciliation
    return summary.recentEntries.some((entry) => {
      if (entry.status !== "PENDING" || !entry.kickoffUtc) return false;
      const koAgeMs = nowMs - new Date(entry.kickoffUtc).getTime();
      return Number.isFinite(koAgeMs) && koAgeMs > 3 * 60 * 60 * 1000;
    });
  }, [summary]);

  return { summary, loading, syncing, error, feedback, fetchLedger, handleSync, isStale };
}

export function ShadowLedgerCard({ ledger }: { ledger: ReturnType<typeof usePaperLedger> }) {
  const { lang, t } = useAppPreferences();
  const { summary, loading, syncing, error, feedback, fetchLedger, handleSync, isStale } = ledger;
  const isInsufficientSample = summary !== null && summary.totalCaptured > 0 && summary.settled < 5;
  return (
    <section
      data-testid="shadow-ledger-card"
      aria-label={t("สมุดบันทึก Paper-Trading Shadow Ledger", "Paper-Trading Shadow Ledger")}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpenCheck className="h-4 w-4 shrink-0 text-[var(--accent-pick)]" />
            <h2 className="font-display text-sm font-bold text-[var(--ink-primary)] sm:text-base">
              {t("Paper-Trading Shadow Ledger", "Paper-Trading Shadow Ledger")}
            </h2>
            {isStale ? (
              <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-hdp)]">
                <Clock className="h-3 w-3" />
                {t("ข้อมูลค้างเก่า", "Stale")}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            {t(
              "บันทึกทรรศนะก่อนเตะแบบไม่ย้อนหลัง (Point-in-Time) พร้อมตรวจผล ROI, Brier และ Log Loss อัตโนมัติ",
              "Append-only pre-kickoff pick ledger with automated post-match ROI, Brier, and Log Loss reconciliation."
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {summary ? (
            <span className="font-mono-num hidden text-[11px] text-[var(--ink-muted)] sm:inline">
              {t(`อัปเดต ${fmtBkkTime(summary.updatedAt)} น.`, `Updated ${fmtBkkTime(summary.updatedAt)} BKK`)}
            </span>
          ) : null}
          <button
            type="button"
            disabled={syncing || loading}
            onClick={() => void handleSync()}
            data-testid="shadow-ledger-sync-btn"
            className="touch-target inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-3 text-xs font-semibold text-[var(--accent-pick)] transition-[background-color,opacity,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-50 [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            <span>
              {syncing
                ? t("กำลังซิงค์...", "Syncing...")
                : t("ซิงค์ & ตรวจผล", "Sync & Reconcile")}
            </span>
          </button>
        </div>
      </div>

      {/* Sync Feedback Pill */}
      {feedback ? (
        <div
          role="status"
          className="font-mono-num mt-3 rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-3 py-2 text-xs font-medium text-[var(--accent-pick)]"
        >
          {t(
            `ซิงค์สำเร็จ · บันทึกเพิ่ม ${feedback.captured} คู่ (ข้ามซ้ำ ${feedback.skippedExisting}) · ตรวจผลจบแล้ว ${feedback.settled} คู่`,
            `Synced · Captured +${feedback.captured} (${feedback.skippedExisting} existing) · Settled +${feedback.settled}`
          )}
        </div>
      ) : null}

      {/* State 1: Loading */}
      {loading ? (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-4" aria-busy="true">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-16 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
          ))}
        </div>
      ) : error ? (
        /* State 2: Error */
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-live)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {error === "sync"
                ? t("ซิงค์และตรวจผลไม่สำเร็จ", "Sync & Reconcile failed.")
                : t("ไม่สามารถโหลดข้อมูล Shadow Ledger", "Unable to load Paper-Trading Shadow Ledger.")}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void (error === "sync" ? handleSync() : fetchLedger())}
            className="touch-target rounded-lg border border-[var(--accent-live-border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            {t("ลองโหลดใหม่", "Retry")}
          </button>
        </div>
      ) : !summary || summary.totalCaptured === 0 ? (
        /* State 3: Empty */
        <div className="mt-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-center">
          <p className="text-xs font-semibold text-[var(--ink-secondary)]">
            {t("ยังไม่มีรายการใน Shadow Ledger", "No paper-trading picks captured yet")}
          </p>
          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
            {t(
              "กดปุ่ม \"ซิงค์ & ตรวจผล\" เพื่อบันทึกคู่ที่กำลังจะเตะวันนี้เข้าสมุดบันทึกแบบ Point-in-Time",
              "Click \"Sync & Reconcile\" to snapshot today's upcoming picks and reconcile finished matches."
            )}
          </p>
        </div>
      ) : (
        /* Loaded Data View (with State 5: Insufficient Data / Abstain banner if settled < 5) */
        <div className="mt-4 space-y-3">
          {isInsufficientSample ? (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-3 py-2 text-[11px] text-[var(--accent-hdp)]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                {t(
                  `ABSTAIN · ตัวอย่างที่จบแล้วยังน้อย (${summary.settled}/5 คู่) ค่า ROI และ Brier ยังไม่นิ่งทางสถิติ`,
                  `ABSTAIN · Preliminary sample (${summary.settled}/5 settled). ROI and Brier are not yet statistically mature.`
                )}
              </span>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                {t("รายการทั้งหมด", "Captured Picks")}
              </p>
              <p className="font-mono-num mt-1 text-lg font-bold text-[var(--ink-primary)]">
                {summary.totalCaptured}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {t(
                  `จบ ${summary.settled} · รอผล ${summary.pending}`,
                  `Settled ${summary.settled} · Pending ${summary.pending}`
                )}
              </p>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                {t("1X2 Hit / Flat ROI", "1X2 Hit / Flat ROI")}
              </p>
              <p className="font-mono-num mt-1 text-lg font-bold text-[var(--accent-pick)]">
                {summary.hitRate1x2Pct !== null ? `${summary.hitRate1x2Pct}%` : "—"}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                ROI {fmtSignedPct(summary.flatRoi1x2Pct)}
              </p>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                {t("+EV Value ROI", "+EV Value ROI")}
              </p>
              <p className="font-mono-num mt-1 text-lg font-bold text-[var(--accent-hdp)]">
                {fmtSignedPct(summary.positiveEvRoiPct)}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {t(`จบแล้ว ${summary.positiveEvSettled} คู่`, `Settled n=${summary.positiveEvSettled}`)}
              </p>
            </div>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                {t("Brier / Log Loss", "Brier / Log Loss")}
              </p>
              <p className="font-mono-num mt-1 text-sm font-bold text-[var(--ink-primary)]">
                {fmtMetric(summary.avgBrier, 4)}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-muted)]">
                LL {fmtMetric(summary.avgLogLoss, 4)}
              </p>
            </div>
          </div>

          {summary.recentEntries.length > 0 ? (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                <span>{t("บันทึกล่าสุด (สูงสุด 5 รายการ)", "Recent Ledger Entries (Latest 5)")}</span>
                <span className="font-mono-num">{summary.recentEntries.length}</span>
              </div>
              <div className="divide-y divide-[var(--border-hairline)]">
                {summary.recentEntries.slice(0, 5).map((entry) => (
                  <div
                    key={entry.matchId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[var(--ink-primary)]">
                        {entry.homeName} <span className="text-[var(--ink-muted)]">vs</span>{" "}
                        {entry.awayName}
                      </p>
                      <p className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {entry.dateBkk} · {entry.leagueCode}
                        {entry.finalHomeScore !== null && entry.finalAwayScore !== null
                          ? ` · FT ${entry.finalHomeScore}-${entry.finalAwayScore}`
                          : ""}
                        {entry.verdict1x2.status === "PICK"
                          ? ` · ${lang === "th" ? entry.verdict1x2.labelTh : entry.verdict1x2.labelEn}`
                          : ""}
                        {entry.verdictHandicap.status === "PICK"
                          ? ` · ${lang === "th" ? entry.verdictHandicap.labelTh : entry.verdictHandicap.labelEn}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.valueEdge?.isPositiveEv ? (
                        <span className="font-mono-num rounded border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-hdp)]">
                          +EV
                        </span>
                      ) : null}
                      {entry.status === "SETTLED" ? (
                        <>
                          {renderLedgerHdpBadge(entry.gradeHandicap, lang)}
                          {(() => {
                            const displayPnl =
                              typeof entry.flatPnl1x2 === "number"
                                ? entry.flatPnl1x2
                                : typeof entry.positiveEvPnl === "number"
                                  ? entry.positiveEvPnl
                                  : null;
                            const displayGrade =
                              entry.grade1x2 ??
                              (typeof entry.positiveEvPnl === "number"
                                ? entry.positiveEvPnl >= 0
                                  ? "WIN"
                                  : "LOSS"
                                : "SETTLED");
                            return (
                              <span
                                className={`font-mono-num rounded px-2 py-0.5 text-[11px] font-bold ${
                                  displayGrade === "WIN"
                                    ? "border border-[var(--grade-full-win-border)] bg-[var(--grade-full-win-bg)] text-[var(--grade-full-win)]"
                                    : displayGrade === "LOSS"
                                      ? "border border-[var(--grade-full-loss-border)] bg-[var(--grade-full-loss-bg)] text-[var(--grade-full-loss)]"
                                      : "bg-[var(--bg-elevated)] text-[var(--ink-muted)]"
                                }`}
                              >
                                {displayGrade}
                                {displayPnl !== null
                                  ? ` (${displayPnl >= 0 ? "+" : ""}${displayPnl.toFixed(2)}u)`
                                  : ""}
                              </span>
                            );
                          })()}
                        </>
                      ) : (
                        <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                          {t("รอผล", "Pending")}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
