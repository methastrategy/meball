"use client";

import { RefreshCw, Star } from "lucide-react";
import { ForecastPanel } from "./ForecastPanel";
import { useCallback, useEffect, useState } from "react";
import type { LiveMatchItem, LiveScheduleResponse } from "@/lib/live/schedule";
import type { MatchCoverage } from "@/lib/live/match-coverage";
import { AppShell } from "./AppShell";
import { MatchCoveragePanel } from "./MatchCoveragePanel";
import { useAppPreferences } from "./AppPreferencesProvider";

interface MatchDetailsProps {
  id: string;
  date: string | null;
  backHref: string;
  initialMatch: LiveMatchItem | null;
  initialUpdatedAt: string | null;
  initialCoverage: MatchCoverage | null;
}

export function MatchDetailsApp({ id, date, backHref, initialMatch, initialUpdatedAt, initialCoverage }: MatchDetailsProps) {
  const { lang, t, isPinned, togglePin } = useAppPreferences();
  const [match, setMatch] = useState(initialMatch);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const [coverage, setCoverage] = useState(initialCoverage);
  const [coverageStale, setCoverageStale] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(Boolean(date && !initialUpdatedAt));
  const pinned = isPinned(id);

  const refresh = useCallback(async () => {
    if (!date || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({ date, matchId: id });
      const response = await fetch(`/api/v1/live/matches?${query}`);
      if (!response.ok) throw new Error("Schedule request failed");
      const schedule: LiveScheduleResponse & { coverage: MatchCoverage | null } = await response.json();
      const nextMatch = schedule.matches.find((item) => item.id === id);
      if (match && !nextMatch) {
        setFailed(true);
        return;
      }
      setMatch(nextMatch ?? null);
      setUpdatedAt(schedule.updatedAt);
      if (schedule.coverage || nextMatch?.status === "POSTPONED") {
        setCoverage(schedule.coverage);
        setCoverageStale(false);
      } else {
        setCoverageStale(Boolean(coverage));
      }
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [coverage, date, id, loading, match]);

  const isLive = match?.status === "LIVE" || match?.status === "HALFTIME";
  useEffect(() => {
    if ((!isLive && match?.status !== "UPCOMING") || loading) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isLive, loading, match?.status, refresh]);

  const fmt = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
      timeZone: "Asia/Bangkok",
      ...options,
    }).format(new Date(value));

  const statusText = {
    LIVE: t("กำลังแข่ง", "Live"),
    HALFTIME: t("พักครึ่ง", "Half-time"),
    UPCOMING: t("ยังไม่เริ่ม", "Upcoming"),
    FINISHED: t("จบการแข่งขัน", "Full time"),
    POSTPONED: t("เลื่อนการแข่งขัน", "Postponed"),
  };
  const panel = "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]";
  const action = "touch-target gap-2 rounded-lg border border-[var(--border-hairline)] px-3 text-xs font-semibold hover:bg-[var(--bg-elevated)]";

  return (
    <AppShell activeTab={backHref === "/picks" ? "picks" : "matches"} backHref={backHref}>
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">{t("รายละเอียดการแข่งขัน", "Match details")}</span>
          <div className="flex gap-2">
            {match ? (
              <button
                type="button"
                aria-pressed={pinned}
                onClick={() => togglePin(id)}
                className={`${action} ${pinned ? "text-[var(--accent-hdp)]" : "text-[var(--ink-secondary)]"}`}
              >
                <Star aria-hidden="true" className={`h-4 w-4 ${pinned ? "fill-current" : ""}`} />
                {pinned ? t("ติดตามแล้ว", "Following") : t("ติดตาม", "Follow")}
              </button>
            ) : null}
            {date ? (
              <button type="button" aria-label={t("รีเฟรชข้อมูล", "Refresh match")} className="touch-target rounded-lg border border-[var(--border-hairline)] disabled:opacity-60" onClick={refresh} disabled={loading}>
                <RefreshCw aria-hidden="true" className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            ) : null}
          </div>
        </div>

        {loading ? <p role="status" className="sr-only">{t("กำลังโหลดข้อมูลคู่แข่ง", "Updating match details")}</p> : null}
        {failed ? (
          <p role="status" className="rounded-lg bg-[var(--accent-hdp-bg)] px-4 py-3 text-sm text-[var(--accent-hdp)]">
            {match
              ? t("อัปเดตไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่โหลดได้", "Refresh failed. Showing the last loaded details.")
              : t("โหลดข้อมูลคู่แข่งไม่สำเร็จ กรุณากดรีเฟรช", "Unable to load match details. Try refreshing.")}
          </p>
        ) : null}

        {match ? (
          <>
            <section className={`${panel} scoreboard px-3 py-5 text-center sm:px-6`}>
              <h1 className="sr-only">{match.homeName} {t("พบ", "vs")} {match.awayName}</h1>
              <p className="text-sm font-semibold text-[var(--accent-pick)]">{t(match.leagueNameTh, match.leagueNameEn)}</p>
              <p className={`mt-2 text-xs font-semibold ${isLive ? "text-[var(--accent-live)]" : "text-[var(--ink-secondary)]"}`}>
                {statusText[match.status]}{match.status === "LIVE" ? ` · ${match.minuteDisplay}` : ""}
              </p>
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-5">
                {[
                  { name: match.homeName, logo: match.homeLogo, role: t("เจ้าบ้าน", "Home") },
                  { name: match.awayName, logo: match.awayLogo, role: t("ทีมเยือน", "Away") },
                ].map((team, index) => (
                  <div key={team.role} className={`min-w-0 self-start ${index === 1 ? "col-start-3 row-start-1" : ""}`}>
                    {team.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={team.logo} alt="" width={48} height={48} className="mx-auto mb-2 h-12 w-12 object-contain" />
                    ) : null}
                    <p className="break-words text-sm font-bold sm:text-lg">{team.name}</p>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">{team.role}</p>
                  </div>
                ))}
                <p key={`${match.homeScore}-${match.awayScore}`} className="score-number col-start-2 row-start-1 whitespace-nowrap text-2xl font-bold sm:text-4xl">
                  {match.homeScore !== null && match.awayScore !== null
                    ? `${match.homeScore} – ${match.awayScore}`
                    : match.status === "UPCOMING" ? match.kickoffTimeBkk : "—"}
                </p>
              </div>
              <div className="mt-5 space-y-1 border-t border-[var(--border-hairline)] pt-3 text-sm text-[var(--ink-secondary)]">
                <p><time dateTime={match.kickoffUtc}>{fmt(match.kickoffUtc, { dateStyle: "medium", timeStyle: "short" })} ICT</time></p>
                <p className="break-words">{match.venue ?? t("ยังไม่มีข้อมูลสนาม", "Venue unavailable")}</p>
              </div>
            </section>

            <ForecastPanel match={match} />
            <MatchCoveragePanel match={match} coverage={coverage} stale={coverageStale} />


            {updatedAt ? (
              <p className="text-center text-xs text-[var(--ink-muted)]">
                {t("อัปเดตล่าสุด", "Last updated")}{" "}
                <time dateTime={updatedAt}>{fmt(updatedAt, { timeStyle: "short" })} ICT</time>
              </p>
            ) : null}
          </>
        ) : (
          <section className={`${panel} p-6 text-center`}>
            <h1 className="text-lg font-bold">{t("รายละเอียดการแข่งขัน", "Match details")}</h1>
            {!failed && !loading ? (
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                {t("ไม่พบคู่นี้ในตารางการแข่งขัน", "This fixture was not found in the schedule.")}
              </p>
            ) : null}
          </section>
        )}
      </div>
    </AppShell>
  );
}
