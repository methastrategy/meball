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

  if (pathname === "/today") {
    return null;
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b12]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/today"
            className="touch-target flex items-center gap-2.5 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/15 font-mono text-xs font-extrabold text-emerald-400">
              mB
            </span>
            <span className="text-base font-bold tracking-tight text-slate-100">meBall</span>
          </Link>
          <span className="hidden rounded border border-emerald-500/30 bg-emerald-950/40 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-block">
            2.0 Quant
          </span>
        </div>

        <nav aria-label="Research" className="order-3 flex w-full flex-wrap gap-1.5 border-t border-slate-800/60 pt-2.5 md:order-2 md:w-auto md:border-t-0 md:pt-0">
          {NAV_ITEMS.map(({ href, en, th }) => {
            const active = pathname === href || pathname?.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`touch-target rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  active
                    ? "border border-emerald-500/40 bg-[#121a2a] text-emerald-300"
                    : "border border-transparent text-slate-300 hover:bg-[#101726] hover:text-white"
                }`}
              >
                {t(en, th)}
              </Link>
            );
          })}
        </nav>

        <div className="order-2 flex items-center gap-2 md:order-3">
          <span className="hidden rounded border border-slate-800 bg-[#0d1320] px-2.5 py-1.5 font-mono text-[11px] text-slate-400 sm:inline-block">
            {timezone === "Asia/Bangkok" ? "ICT (UTC+7)" : "UTC"}
          </span>
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "th" : "en")}
            className="touch-target rounded-md border border-slate-700/80 bg-[#101726] px-3 text-xs font-semibold text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            {lang === "en" ? "TH / EN" : "EN / TH"}
          </button>
        </div>
      </div>
    </header>
  );
}
