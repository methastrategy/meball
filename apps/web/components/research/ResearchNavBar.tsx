"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { useResearchLocale } from "./LocaleContext";

const NAV_ITEMS = [
  { href: "/today", en: "Today", th: "ตารางแข่ง" },
  { href: "/lab", en: "Lab", th: "ห้องทดลอง" },
  { href: "/backtests", en: "Backtests", th: "แบ็กเทสต์" },
  { href: "/performance", en: "Performance", th: "ผลประเมิน" },
  { href: "/data", en: "Data", th: "แหล่งข้อมูล" },
  { href: "/settings", en: "Settings", th: "ตั้งค่า" },
];

export function ResearchNavBar() {
  const pathname = usePathname();
  const { lang, setLang, timezone, t } = useResearchLocale();

  return (
    <div className="mb-8 border-b border-pitch-border pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            {t("meBall 2.0 Research Preview", "meBall 2.0 พื้นที่วิจัยเชิงปริมาณ")}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {t(`Local-first · ${timezone}`, `ประมวลผลบนเครื่อง · ${timezone}`)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === "en" ? "th" : "en")}
          className="touch-target rounded-md border border-pitch-border bg-pitch-card px-3 text-xs font-semibold text-slate-200 hover:bg-pitch-elevated focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          {lang === "en" ? "TH / EN" : "EN / TH"}
        </button>
      </div>
      <nav aria-label="Research" className="mt-3 flex flex-wrap gap-2">
        {NAV_ITEMS.map(({ href, en, th }) => {
          const active = pathname === href || pathname?.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`touch-target rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                active
                  ? "border border-emerald-500/40 bg-pitch-elevated text-emerald-300"
                  : "border border-transparent text-slate-300 hover:bg-pitch-card hover:text-white"
              }`}
            >
              {t(en, th)}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
