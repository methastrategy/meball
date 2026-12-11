"use client";

import { ChartNoAxesCombined } from "lucide-react";
import type { LiveMatchItem } from "@/lib/live/schedule";
import { useAppPreferences } from "./AppPreferencesProvider";

const reasons = {
  NO_ISSUED_FORECAST: ["ยังไม่มีบันทึกคำทำนายที่ออกก่อนเริ่มแข่งสำหรับคู่นี้", "No pre-match forecast was issued for this fixture."],
  INSUFFICIENT_COVERAGE: ["ข้อมูลการแข่งขันย้อนหลังยังไม่พอสำหรับการประเมิน", "There is insufficient match history to forecast."],
  UNCALIBRATED: ["โมเดลยังไม่ผ่านการตรวจสอบความน่าจะเป็น", "Model calibration has yet to be verified."],
  INVALID_SNAPSHOT: ["ตรวจสอบเวลาออกผลหรือความน่าจะเป็นไม่ได้", "Forecast timestamps or probabilities could not be verified."],
  POSTPONED: ["รอยืนยันเวลาแข่งใหม่", "Waiting for the revised kick-off time."],
} as const;

export function ForecastPanel({ match }: { match: LiveMatchItem }) {
  const { verdict, marketReference } = match;
  const { t, lang } = useAppPreferences();
  const forecast = verdict.forecast;
  const reason = verdict.reasonCode ?? "NO_ISSUED_FORECAST";
  const labels = reasons[reason];
  const percent = (p: number) => (100 * p).toFixed(1) + "%";

  return (
    <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <ChartNoAxesCombined className="h-5 w-5 text-[var(--accent-pick)]" aria-hidden="true" />
        {t("คาดการณ์ก่อนแข่ง", "Pre-match forecast")}
      </h2>
      {forecast ? (
        <>
          <dl className="mt-4 grid grid-cols-3 text-center">
            {[
              { name: t("เจ้าบ้าน", "Home"), value: forecast.home },
              { name: t("เสมอ", "Draw"), value: forecast.draw },
              { name: t("ทีมเยือน", "Away"), value: forecast.away },
            ].map(({ name, value }) => (
              <div key={name}>
                <dt className="text-xs text-[var(--ink-secondary)]">{name}</dt>
                <dd className="font-display text-xl font-bold">{percent(value)}</dd>
              </div>
            ))}
          </dl>
          <div aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-full">
            <span className="bg-[var(--accent-pick)]" style={{ flex: forecast.home }} />
            <span className="bg-[var(--ink-muted)]" style={{ flex: forecast.draw }} />
            <span className="bg-[var(--accent-hdp)]" style={{ flex: forecast.away }} />
          </div>
          <dl className="mt-3 divide-y divide-[var(--border-hairline)] text-sm">
            {[
              [t("มากกว่า 2.5 ประตู", "Over 2.5 goals"), percent(forecast.over25)],
              [t("ทั้งสองทีมทำประตู", "Both teams score"), percent(forecast.btts)],
              [t("ผลการแข่งขัน", "Result"), t(verdict.verdict1x2.labelTh, verdict.verdict1x2.labelEn)],
              [t("ต่อ/รอง", "Handicap"), t(verdict.verdictHandicap.labelTh, verdict.verdictHandicap.labelEn)],
            ].map(([name, value]) => (
              <div key={name} className="flex justify-between gap-3 py-2">
                <dt>{name}</dt><dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {forecast.model} · {t("ใช้ข้อมูลถึง", "Cutoff")}{" "}
            <time dateTime={forecast.data_cutoff_at}>
              {new Date(forecast.data_cutoff_at).toLocaleString(lang === "th" ? "th-TH" : "en-GB",
                { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" })} ICT
            </time>
          </p>
        </>
      ) : (
        <div className="mt-2 text-sm" data-reason={reason}>
          <p className="font-semibold text-[var(--accent-hdp)]">{t("งดทำนาย", "Forecast withheld")} · ABSTAIN</p>
          <p className="mt-1 text-[var(--ink-secondary)]">{t(labels[0], labels[1])}</p>
        </div>
      )}
      {marketReference && (
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
          <h3 className="text-sm font-semibold">{t("ความน่าจะเป็นจากราคาตลาด", "Market-implied probabilities")}</h3>
          <p className="text-xs text-[var(--ink-muted)]">
            {marketReference.source} · {t("หักส่วนต่างราคาแล้ว", "Margin removed")} ·{" "}
            {new Date(marketReference.observedAt).toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", timeStyle: "short" })} ICT
          </p>
          <dl className="mt-3 grid grid-cols-3 text-center">
            {([["home", t("เจ้าบ้าน", "Home")], ["draw", t("เสมอ", "Draw")], ["away", t("ทีมเยือน", "Away")]] as const)
              .map(([side, label]) => (
                <div key={side}>
                  <dt className="text-xs text-[var(--ink-secondary)]">{label}</dt>
                  <dd className="font-display text-lg font-semibold">{percent(marketReference[side])}</dd>
                </div>
              ))}
          </dl>
        </div>
      )}
    </section>
  );
}
