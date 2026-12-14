"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { useResearchLocale } from "./LocaleContext";

const NAV_ITEMS = [
  { href: "/backtests", en: "Backtests", th: "แบ็กเทสต์" },
  { href: "/performance", en: "Performance", th: "ผลประเมิน" },
  { href: "/lab", en: "Lab", th: "ห้องทดลอง" },
  { href: "/data", en: "Data", th: "แหล่งข้อมูล" },
  { href: "/settings", en: "Settings", th: "ตั้งค่า" },
];

export function ResearchNavBar() {
  const pathname = usePathname();
  const { timezone, t } = useResearchLocale();

  if (pathname === "/today") {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2">
      <nav aria-label="Research Sections" className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto">
        {NAV_ITEMS.map(({ href, en, th }) => {
          const active = pathname === href || pathname?.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`touch-target inline-flex min-h-[44px] shrink-0 items-center rounded-lg border px-3.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                active
                  ? "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
                  : "border-transparent text-[var(--ink-muted)] [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)] [&:active]:opacity-90"
              }`}
            >
              {t(en, th)}
            </Link>
          );
        })}
      </nav>

      <span className="font-mono-num hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-muted)] sm:inline-block">
        {timezone === "Asia/Bangkok" ? "ICT (UTC+7)" : "UTC"}
      </span>
    </div>
  );
}
