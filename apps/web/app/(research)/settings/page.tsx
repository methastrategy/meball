"use client";

import React from "react";
import { useResearchLocale } from "@/components/research/LocaleContext";

export default function SettingsPage() {
  const { lang, setLang, timezone, setTimezone, t } = useResearchLocale();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">
          {t("Settings", "ตั้งค่าระบบ")}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {t(
            "Configure display language, timezone presentation, and inspect local runtime defaults.",
            "กำหนดภาษาการแสดงผล โซนเวลา และค่าเริ่มต้นของระบบวิจัยบนเครื่อง"
          )}
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-pitch-border bg-pitch-card p-5">
          <h2 className="text-sm font-semibold text-slate-100">{t("Language", "ภาษา")}</h2>
          <p className="mt-1 text-xs text-slate-400">
            {t("Switch between English and Thai typography.", "สลับการแสดงผลระหว่างภาษาอังกฤษและภาษาไทย")}
          </p>
          <div className="mt-4 flex gap-2">
            {(["en", "th"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`touch-target rounded-md px-4 text-xs font-semibold ${
                  lang === code
                    ? "border border-emerald-500/40 bg-pitch-elevated text-emerald-300"
                    : "border border-pitch-border bg-pitch-dark text-slate-300 hover:bg-pitch-elevated"
                }`}
              >
                {code === "en" ? "English (EN)" : "ภาษาไทย (TH)"}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-pitch-border bg-pitch-card p-5">
          <h2 className="text-sm font-semibold text-slate-100">{t("Display Timezone", "โซนเวลาที่แสดง")}</h2>
          <p className="mt-1 text-xs text-slate-400">
            {t("Underlying Parquet & JSON storage always remains ISO 8601 UTC.", "ข้อมูลต้นทางเก็บเป็น ISO 8601 UTC เสมอ")}
          </p>
          <div className="mt-4 flex gap-2">
            {(["Asia/Bangkok", "UTC"] as const).map((tz) => (
              <button
                key={tz}
                type="button"
                onClick={() => setTimezone(tz)}
                className={`touch-target rounded-md px-4 text-xs font-semibold ${
                  timezone === tz
                    ? "border border-emerald-500/40 bg-pitch-elevated text-emerald-300"
                    : "border border-pitch-border bg-pitch-dark text-slate-300 hover:bg-pitch-elevated"
                }`}
              >
                {tz}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-pitch-border bg-pitch-card p-5 text-xs text-slate-300">
        <h2 className="text-sm font-semibold text-slate-100">{t("Runtime Diagnostics", "ข้อมูลระบบ")}</h2>
        <dl className="mt-3 grid gap-2 font-mono sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">Store Engine</dt>
            <dd className="text-slate-100">DuckDB + Apache Parquet (Read-Only)</dd>
          </div>
          <div>
            <dt className="text-slate-400">Season Policy Lock</dt>
            <dd className="text-rose-300">DATA_BLOCKED:SEASON_2025_26_FORBIDDEN</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
