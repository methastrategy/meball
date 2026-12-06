import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

const navigation = [
  { href: "/today", label: "Today" },
  { href: "/lab", label: "Lab" },
  { href: "/backtests", label: "Backtests" },
  { href: "/performance", label: "Performance" },
  { href: "/data", label: "Data" },
  { href: "/settings", label: "Settings" },
];

export const metadata: Metadata = {
  title: "meBall Research Preview",
  description: "Local football research and historical forecast evaluation.",
};

export default function ResearchLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <p className="font-semibold text-slate-100">Research Preview</p>
      <nav aria-label="Research" className="mb-8 mt-3 flex flex-wrap gap-2 border-b border-pitch-border pb-4">
        {navigation.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="touch-target rounded-md px-3 text-sm text-slate-300 hover:bg-pitch-card hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
