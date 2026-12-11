"use client";

import { useState } from "react";
import type { MatchCoverage } from "@/lib/live/match-coverage";
import type { LiveMatchItem } from "@/lib/live/schedule";
import { useAppPreferences } from "./AppPreferencesProvider";

const stats = [
  ["possessionPct", "ครองบอล", "Possession"],
  ["totalShots", "ยิงทั้งหมด", "Total shots"],
  ["shotsOnTarget", "ยิงเข้ากรอบ", "Shots on target"],
  ["wonCorners", "เตะมุม", "Corners"],
  ["foulsCommitted", "ทำฟาวล์", "Fouls"],
  ["yellowCards", "ใบเหลือง", "Yellow cards"],
  ["redCards", "ใบแดง", "Red cards"],
] as const;

const eventLabels: Record<string, string> = {
  goal: "ประตู",
  "start-delay": "หยุดเกมชั่วคราว",
  "end-delay": "กลับมาแข่งขัน",
  "own-goal": "เข้าประตูตัวเอง",
  "penalty---scored": "ยิงจุดโทษเข้า",
  "yellow-card": "ใบเหลือง",
  "red-card": "ใบแดง",
  substitution: "เปลี่ยนตัว",
};

export function MatchCoveragePanel({ match, coverage, stale }: {
  match: LiveMatchItem;
  coverage: MatchCoverage | null;
  stale: boolean;
}) {
  const { t } = useAppPreferences();
  const [view, setView] = useState<"events" | "lineups" | "stats">("events");
  const tabs = [
    ["events", t("เหตุการณ์", "Events")],
    ["lineups", t("รายชื่อ", "Lineups")],
    ["stats", t("สถิติ", "Stats")],
  ] as const;
  const statRows = stats.flatMap(([name, th, en]) => {
    const row = coverage?.stats.find((stat) => stat.name === name);
    return row ? [{ ...row, label: t(th, en) }] : [];
  });
  const empty = (message: string) => <p className="py-4 text-sm text-[var(--ink-muted)]">{message}</p>;

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:p-4">
      <div role="group" aria-label={t("ข้อมูลการแข่งขัน", "Match coverage")} className="sport-segments grid grid-cols-3">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            aria-controls="match-coverage-panel"
            onClick={() => setView(id)}
            className={`touch-target rounded-lg border text-xs font-semibold ${view === id
              ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
              : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div key={view} id="match-coverage-panel" className="sport-enter mt-2">
        {stale ? (
          <p role="status" className="px-1 py-2 text-xs text-[var(--accent-hdp)]">
            {t("กำลังแสดงรายละเอียดจากการโหลดครั้งก่อน", "Showing match coverage from the previous update.")}
          </p>
        ) : null}
        {view === "events" && (
          coverage?.events.length ? (
            <ol className="divide-y divide-[var(--border-hairline)]">
              {coverage.events.map((event) => (
                <li key={event.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2 px-1 py-3">
                  <span className="font-mono-num break-words text-xs font-bold text-[var(--accent-pick)]">{event.minute}</span>
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-semibold">{t(eventLabels[event.type] ?? event.label, event.label)}</p>
                    {event.players.length ? <p className="text-sm text-[var(--ink-secondary)]">{event.players.join(" · ")}</p> : null}
                    {event.team ? <p className="text-xs text-[var(--ink-muted)]">{event.team}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : empty(match.status === "UPCOMING"
            ? t("การแข่งขันยังไม่เริ่ม", "The match has yet to start.")
            : t("ยังไม่มีข้อมูลเหตุการณ์", "Match events are unavailable."))
        )}
        {view === "lineups" && (
          <div className="grid grid-cols-2 gap-3 divide-x divide-[var(--border-hairline)]">
            {(["home", "away"] as const).map((side) => (
              <div key={side} className={`min-w-0 pt-2 ${side === "away" ? "pl-3" : ""}`}>
                <h2 className="break-words text-sm font-bold">{side === "home" ? match.homeName : match.awayName}</h2>
                {coverage?.lineups[side]?.length ? (
                  <ol className="mt-1 divide-y divide-[var(--border-hairline)]">
                    {coverage.lineups[side].map((player) => (
                      <li key={player.id} className="flex gap-2 py-2 text-xs">
                        <span className="font-mono-num w-6 shrink-0 text-[var(--ink-muted)]">{player.number ?? "—"}</span>
                        <span className="min-w-0 break-words">{player.name}</span>
                      </li>
                    ))}
                  </ol>
                ) : empty(t("ยังไม่มีรายชื่อตัวจริง", "Starting lineup unavailable."))}
              </div>
            ))}
          </div>
        )}
        {view === "stats" && (
          statRows.length ? (
            <table className="w-full table-fixed text-center text-sm">
              <thead className="text-xs text-[var(--ink-muted)]">
                <tr>
                  <th scope="col" className="w-1/4 break-words py-2">{match.homeName}</th>
                  <th scope="col" className="py-2">{t("สถิติ", "Statistic")}</th>
                  <th scope="col" className="w-1/4 break-words py-2">{match.awayName}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {statRows.map(({ name, label, home, away }) => (
                  <tr key={name}>
                    <td className="font-mono-num py-3 font-semibold">{home}{name === "possessionPct" ? "%" : ""}</td>
                    <th scope="row" className="py-3 font-medium text-[var(--ink-secondary)]">{label}</th>
                    <td className="font-mono-num py-3 font-semibold">{away}{name === "possessionPct" ? "%" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : empty(t("ยังไม่มีสถิติการแข่งขัน", "Match statistics are unavailable."))
        )}
      </div>
      {coverage && (coverage.events.length || coverage.stats.length || Object.keys(coverage.lineups).length) ? (
        <p className="mt-2 text-xs text-[var(--ink-muted)]">{t("ข้อมูลการแข่งขันจาก ESPN", "Match coverage by ESPN")}</p>
      ) : null}
    </section>
  );
}
