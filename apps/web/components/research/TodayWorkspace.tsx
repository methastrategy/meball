"use client";

import Link from "next/link";
import React, { useState } from "react";
import type { FixtureSummaryCard, ResearchMeta, TodayPayload } from "@/lib/research/contracts";
import { useResearchLocale } from "./LocaleContext";
import { ProbabilityBar } from "./ProbabilityBar";
import { ProvenanceBadges, ResearchStateBanner } from "./ResearchStateBanner";

interface TodayWorkspaceProps {
  initialData: TodayPayload | null;
  meta: ResearchMeta;
  error: { code: string; message: string } | null;
}

export function TodayWorkspace({ initialData, meta, error }: TodayWorkspaceProps) {
  const { t, formatDateTime } = useResearchLocale();
  const [selectedDate, setSelectedDate] = useState<string | null>(initialData?.selected_date ?? null);
  const [fixtures, setFixtures] = useState<FixtureSummaryCard[]>(initialData?.fixtures ?? []);
  const [compFilter, setCompFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);
  const [fetchErr, setFetchErr] = useState<string | null>(error ? `${error.code}: ${error.message}` : null);

  const availableDates = initialData?.available_dates ?? [];

  async function handleDateChange(nextDate: string) {
    setSelectedDate(nextDate);
    setLoading(true);
    setFetchErr(null);
    try {
      const res = await fetch(`/api/v1/today?date=${encodeURIComponent(nextDate)}`);
      const json = await res.json();
      if (!res.ok || json.error) {
        setFetchErr(json.error?.message ?? "Failed to load date fixtures");
        setFixtures([]);
      } else {
        setFixtures(json.data?.fixtures ?? []);
      }
    } catch (err) {
      setFetchErr(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  const competitions = ["ALL", "EPL", "SERIE_A", "BUNDESLIGA", "UCL", "UEL"];
  const visibleFixtures =
    compFilter === "ALL" ? fixtures : fixtures.filter((f) => f.competition_code === compFilter);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            {t("Today", "ตารางแข่งและคำพยากรณ์")}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {t(
              "Browse point-in-time forecasts from the active immutable release.",
              "เรียกดูคำพยากรณ์ ณ เวลาตัดข้อมูลจาก release ที่ใช้งานอยู่"
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <ProvenanceBadges
            issuanceMode={fixtures[0]?.forecast?.issuance_mode}
            calibrationStatus={fixtures[0]?.forecast?.calibration_status}
          />
          {meta.release_id ? (
            <span className="font-mono text-[11px] text-slate-400">
              Release: {meta.release_id}
            </span>
          ) : null}
        </div>
      </header>

      {/* Date & Competition Controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-pitch-border bg-pitch-card p-3">
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <span>{t("Match Date (ICT)", "วันแข่ง (ICT)")}</span>
          <select
            aria-label="Match Date"
            value={selectedDate ?? ""}
            onChange={(e) => handleDateChange(e.target.value)}
            className="touch-target rounded-md border border-pitch-border bg-pitch-dark px-3 text-xs text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            {availableDates.map((d) => (
              <option key={d.date_bangkok} value={d.date_bangkok}>
                {d.date_bangkok} ({d.total} · {d.available} avail / {d.abstained} abstain)
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Competition filter">
          {competitions.map((comp) => (
            <button
              key={comp}
              type="button"
              onClick={() => setCompFilter(comp)}
              className={`touch-target rounded-md px-3 text-xs font-medium transition-colors ${
                compFilter === comp
                  ? "border border-emerald-500/40 bg-pitch-elevated text-emerald-300"
                  : "border border-pitch-border bg-pitch-dark text-slate-400 hover:text-slate-100"
              }`}
            >
              {comp}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <ResearchStateBanner
          state="loading"
          title={t("Loading fixtures...", "กำลังโหลดข้อมูล...")}
          message={t("Reading pinned release snapshot.", "กำลังอ่านข้อมูลจาก snapshot")}
        />
      ) : fetchErr ? (
        <ResearchStateBanner
          state="error"
          title={t("Release Unavailable", "ไม่สามารถอ่าน Release ได้")}
          message={fetchErr}
        />
      ) : visibleFixtures.length === 0 ? (
        <ResearchStateBanner
          state="empty"
          title={t("No Fixtures Found", "ไม่พบคู่แข่งขัน")}
          message={t(
            "No matches match the selected date and competition filter.",
            "ไม่มีคู่แข่งขันในวันที่หรือรายการที่เลือก"
          )}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleFixtures.map((fx) => {
            const fc = fx.forecast;
            const isAbstain = !fc || fc.disposition !== "AVAILABLE";
            return (
              <Link
                key={fx.fixture_id}
                href={`/matches/${fx.fixture_id}`}
                className="block rounded-lg border border-pitch-border bg-pitch-card p-4 transition-colors hover:border-emerald-500/40 hover:bg-pitch-elevated/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-mono font-semibold text-emerald-400">
                    {fx.competition_code} · {fx.season}
                  </span>
                  <span className="tabular-nums">{formatDateTime(fx.kickoff_utc)}</span>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-slate-100">
                      {fx.home_team_name} <span className="text-slate-500">vs</span> {fx.away_team_name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {fx.is_neutral_venue ? "Neutral Venue · " : ""}
                      {fx.venue ?? "TBD"}
                    </p>
                  </div>
                  {fx.result ? (
                    <div className="shrink-0 rounded border border-pitch-border bg-pitch-dark px-2.5 py-1 font-mono text-sm font-bold tabular-nums text-slate-100">
                      {fx.result.home_goals} - {fx.result.away_goals}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3">
                  {isAbstain ? (
                    <div className="flex flex-wrap items-center gap-2 rounded border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-xs text-amber-200">
                      <span className="font-mono font-semibold">ABSTAIN</span>
                      <span className="text-amber-300/80">
                        {fc?.reason_codes?.join(", ") || "INSUFFICIENT_COVERAGE"}
                      </span>
                    </div>
                  ) : (
                    <ProbabilityBar
                      probHome={fc.prob_home ?? 0}
                      probDraw={fc.prob_draw ?? 0}
                      probAway={fc.prob_away ?? 0}
                    />
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
