"use client";

import React from "react";
import { useResearchLocale } from "@/components/research/LocaleContext";

export default function SettingsPage() {
  const { lang, setLang, timezone, setTimezone, t } = useResearchLocale();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
          {t("Settings", "ตั้งค่าระบบ")}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {t(
            "Configure display language, timezone presentation, and inspect local runtime defaults.",
            "กำหนดภาษาการแสดงผล โซนเวลา และค่าเริ่มต้นของระบบวิจัยบนเครื่อง"
          )}
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">{t("Language", "ภาษา")}</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t("Switch between English and Thai typography.", "สลับการแสดงผลระหว่างภาษาอังกฤษและภาษาไทย")}
          </p>
          <div className="mt-4 flex gap-2">
            {(["en", "th"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`touch-target rounded-lg border px-4 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  lang === code
                    ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)] [&:hover]:opacity-90 [&:active]:opacity-80"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90"
                }`}
              >
                {code === "en" ? "English (EN)" : "ภาษาไทย (TH)"}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">{t("Display Timezone", "โซนเวลาที่แสดง")}</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {t("Underlying Parquet & JSON storage always remains ISO 8601 UTC.", "ข้อมูลต้นทางเก็บเป็น ISO 8601 UTC เสมอ")}
          </p>
          <div className="mt-4 flex gap-2">
            {(["Asia/Bangkok", "UTC"] as const).map((tz) => (
              <button
                key={tz}
                type="button"
                onClick={() => setTimezone(tz)}
                className={`touch-target rounded-lg border px-4 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  timezone === tz
                    ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)] [&:hover]:opacity-90 [&:active]:opacity-80"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90"
                }`}
              >
                {tz}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--ink-secondary)]">
        <h2 className="text-sm font-semibold text-[var(--ink-primary)]">{t("Runtime Diagnostics", "ข้อมูลระบบ")}</h2>
        <dl className="font-mono-num mt-3 grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-[var(--ink-muted)]">Store Engine</dt>
            <dd className="text-[var(--ink-primary)]">DuckDB + Apache Parquet (Read-Only)</dd>
          </div>
          <div>
            <dt className="text-[var(--ink-muted)]">Season Policy Lock</dt>
            <dd className="font-semibold text-[var(--accent-live)]">DATA_BLOCKED:SEASON_2025_26_FORBIDDEN</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
