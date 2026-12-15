"use client";

import { useId, useState } from "react";
import type { PaperLedgerSummary } from "@/lib/live/ledger";
import { useAppPreferences } from "./AppPreferencesProvider";

interface LedgerAnalyticsCardProps {
  summary: PaperLedgerSummary | null;
  loading: boolean;
  failed: boolean;
  stale: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

const refreshClass = "touch-target rounded-md border border-[var(--border-strong)] px-3 text-sm font-semibold text-[var(--ink-primary)] disabled:opacity-50 [&:hover]:bg-[var(--bg-elevated)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]";

function signed(value: number | null, suffix: string) {
  return value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}${suffix}`;
}

function EquityCurve({ curve, market }: { curve: PaperLedgerSummary["equityCurve"]; market: string }) {
  const { t } = useAppPreferences();
  const id = useId();
  const values = curve.map((point) => point.cumulativePnl);
  const last = curve[curve.length - 1];
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const y = (value: number) => min === max ? 60 : 8 + (max - value) / (max - min) * 104;
  const baseline = y(0);
  const firstDay = Date.parse(curve[0].dateBkk);
  const elapsed = Date.parse(last.dateBkk) - firstDay;
  const points = [
    `0,${baseline}`,
    ...curve.map((point) => {
      const x = elapsed > 0 ? 24 + 616 * (Date.parse(point.dateBkk) - firstDay) / elapsed : 640;
      return `${x},${y(point.cumulativePnl)}`;
    }),
  ].join(" ");

  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-display text-sm font-semibold">{t("กำไรสะสม " + market, market + " equity curve")}</h3>
        <dl className="font-mono-num flex flex-wrap gap-x-4 text-xs">
          <div className="flex gap-1"><dt className="text-[var(--ink-muted)]">{t("ต่ำสุด", "Min")}</dt><dd>{signed(min, "u")}</dd></div>
          <div className="flex gap-1"><dt className="text-[var(--ink-muted)]">{t("สูงสุด", "Max")}</dt><dd>{signed(max, "u")}</dd></div>
          <div className="flex gap-1"><dt className="text-[var(--ink-muted)]">{t("ล่าสุด", "Current")}</dt><dd>{signed(last.cumulativePnl, "u")}</dd></div>
        </dl>
      </figcaption>
      <svg
        role="img"
        aria-label={t("กราฟกำไรสะสมจากการเดิมพันจำลอง " + market, "Cumulative paper-trading " + market + " profit and loss")}
        viewBox="0 0 640 120"
        preserveAspectRatio="none"
        className="mt-3 h-28 w-full sm:h-36"
      >
        <defs>
          <clipPath id={`${id}-positive`}><rect width="640" height={baseline} /></clipPath>
          <clipPath id={`${id}-negative`}><rect y={baseline} width="640" height={120 - baseline} /></clipPath>
        </defs>
        {[
          { region: "positive", color: "var(--accent-pick)" },
          { region: "negative", color: "var(--accent-live)" },
        ].map(({ region, color }) => (
          <g key={region} clipPath={`url(#${id}-${region})`}>
            <polygon points={`${points} 640,${baseline}`} fill={color} fillOpacity="0.16" />
            <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        <line x1="0" x2="640" y1={baseline} y2={baseline} stroke="var(--ink-muted)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="font-mono-num flex justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <time>{curve[0].dateBkk}</time>
        <span>{t("เส้นฐาน", "Baseline")} 0.00u</span>
        {elapsed > 0 ? <time>{last.dateBkk}</time> : null}
      </div>
    </figure>
  );
}

export function LedgerAnalyticsCard({ summary, loading, failed, stale, refreshing, onRefresh }: LedgerAnalyticsCardProps) {
  const { t } = useAppPreferences();
  const [handicap, setHandicap] = useState(false);
  const market = handicap ? t("ต่อ/รอง", "Handicap") : "1X2";
  const settled = (handicap ? summary?.settledHdp : summary?.settled) ?? 0;
  const clv = (handicap ? summary?.avgClvHdpPct : summary?.avgClv1x2Pct) ?? null;
  const roi = (handicap ? summary?.flatRoiHdpPct : summary?.flatRoi1x2Pct) ?? null;
  const curve = (handicap ? summary?.hdpEquityCurve : summary?.equityCurve) ?? [];
  const leagues = handicap ? summary?.byLeague.filter((league) => league.settledHdp > 0)
    .sort((a, b) => b.settledHdp - a.settledHdp || a.leagueCode.localeCompare(b.leagueCode))
    : summary?.byLeague;
  const tableLabel = t("ผลแยกตามลีก", "Per-league results");

  return (
    <section data-testid="ledger-analytics-card" aria-labelledby="ledger-analytics-heading" className="min-w-0 space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ledger-analytics-heading" className="font-display text-base font-bold">
          {t("ผลการเดิมพันจำลอง", "Paper-trading analytics")}
        </h2>
        <div role="group" aria-label={t("ตลาดเดิมพัน", "Bet market")} className="flex rounded-lg border border-[var(--border-hairline)] p-0.5">
          {[false, true].map((isHandicap) => (
            <button
              key={String(isHandicap)}
              type="button"
              aria-pressed={handicap === isHandicap}
              onClick={() => setHandicap(isHandicap)}
              className={refreshClass + (handicap === isHandicap
                ? " border-transparent bg-[var(--bg-elevated)]"
                : " border-transparent")}
            >
              {isHandicap ? t("ต่อ/รอง", "Handicap") : "1X2"}
            </button>
          ))}
        </div>
      </header>
      {loading ? (
        <div role="status" aria-busy="true" className="h-28 rounded-md bg-[var(--bg-elevated)] motion-safe:animate-pulse">
          <span className="sr-only">{t("กำลังโหลดผล", "Loading analytics")}</span>
        </div>
      ) : failed ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-sm text-[var(--accent-live)]">{t("โหลดผลการเดิมพันจำลองไม่สำเร็จ", "Unable to load paper-trading analytics.")}</p>
          <button type="button" onClick={onRefresh} disabled={refreshing} className={refreshClass}>
            {t("ลองโหลดใหม่", "Retry analytics")}
          </button>
        </div>
      ) : !summary ? null : (
        <>
          {stale ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--accent-hdp)]">
              <p role="status">
                {t("ข้อมูลค้างเก่า", "Stale data")} ·{" "}
                <time dateTime={summary.updatedAt}>
                  {new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short",
                  }).format(new Date(summary.updatedAt))}
                </time>{" "}BKK
              </p>
              <button type="button" onClick={onRefresh} disabled={refreshing} className={refreshClass}>
                {t("รีเฟรชผล", "Refresh analytics")}
              </button>
            </div>
          ) : null}
          {settled > 0 ? (
            <dl className="font-mono-num flex flex-wrap gap-2 text-xs text-[var(--ink-secondary)]">
              <div className="flex gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-1">
                <dt>Flat ROI</dt><dd>{signed(roi, "%")}</dd>
              </div>
              <div className="flex rounded-md bg-[var(--bg-elevated)] px-2 py-1">
                <dt>{t("CLV เฉลี่ย " + market, "Avg " + market + " CLV")}</dt>
                <dd>{" "}{signed(clv, "%")}</dd>
              </div>
            </dl>
          ) : null}
          {settled < 5 ? (
            <p role="status" className="rounded-md bg-[var(--accent-hdp-bg)] px-3 py-2 text-sm text-[var(--accent-hdp)]">
              {t(`ABSTAIN · ผลเบื้องต้น (${settled}/5 คู่)`, `ABSTAIN · Preliminary sample (${settled}/5 settled)`)}
            </p>
          ) : null}
          {settled === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">{handicap ? t("ยังไม่มีผลต่อ/รอง", "No settled handicap picks yet.") : t("ยังไม่มีรายการที่ตรวจผลแล้ว", "No settled picks yet.")}</p>
          ) : (
            <>
              {curve.length > 0 && roi !== null ? <EquityCurve curve={curve} market={market} /> : (
                <p className="text-sm text-[var(--ink-muted)]">{t("ยังไม่มีข้อมูลกำไรขาดทุน 1X2", "No 1X2 profit or loss recorded yet.")}</p>
              )}
              <div role="region" aria-label={tableLabel} tabIndex={0} className="overflow-x-auto border-t border-[var(--border-hairline)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]">
                <table className="w-full min-w-[25rem] text-xs">
                  <caption className="py-2 text-left font-display text-sm font-semibold">{tableLabel}</caption>
                  <thead className="text-right text-[var(--ink-muted)]">
                    <tr>
                      <th scope="col" className="py-2 text-left">{t("ลีก", "League")}</th>
                      <th scope="col" className="px-2">{t("ตรวจผลแล้ว", "Settled")}</th>
                      {!handicap && <th scope="col" className="px-2">{t("ชนะ %", "Win %")}</th>}
                      <th scope="col" className="px-2">Flat ROI</th>
                      <th scope="col">{t("CLV เฉลี่ย", "Avg CLV")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {leagues?.map((league) => (
                      <tr key={league.leagueCode} className="text-right">
                        <th scope="row" className="py-2 text-left font-medium">{league.leagueCode}</th>
                        <td className="font-mono-num px-2">{handicap ? league.settledHdp : league.settled}</td>
                        {!handicap && <td className="font-mono-num px-2">{league.winRatePct === null ? "—" : `${league.winRatePct.toFixed(1)}%`}</td>}
                        <td className="font-mono-num px-2">{signed(handicap ? league.flatRoiHdpPct : league.flatRoiPct, "%")}</td>
                        <td className="font-mono-num">{signed(handicap ? league.avgClvHdpPct : league.avgClv1x2Pct, "%")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
