"use client";

import { CalendarDays, Moon, Sun, Trophy } from "lucide-react";
import Link from "next/link";
import React from "react";
import { useAppPreferences } from "./AppPreferencesProvider";

interface AppShellProps {
  activeTab: "matches" | "picks";
  liveCount?: number;
  onLiveClick?: () => void;
  children: React.ReactNode;
}

export function AppShell({ activeTab, liveCount = 0, onLiveClick, children }: AppShellProps) {
  const { lang, toggleLang, t, theme, toggleTheme } = useAppPreferences();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition-[background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
      {/* Single-Row Sticky Topbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          {/* Left: Brand */}
          <Link
            href="/"
            className="touch-target flex items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            <span className="font-mono-num flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-xs font-bold text-[var(--accent-pick)]">
              mB
            </span>
            <div className="min-w-0">
              <p className="font-display text-base font-bold leading-tight tracking-tight text-[var(--ink-primary)]">
                meBall
              </p>
              <p className="hidden text-[11px] leading-tight text-[var(--ink-muted)] sm:block">
                {t("ตารางบอลสด & ผลคัดกรอง", "Live Football & Picks")}
              </p>
            </div>
          </Link>

          {/* Center: Desktop Segmented Navigation */}
          <nav
            aria-label="Main"
            className="hidden items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 sm:flex"
          >
            <Link
              href="/"
              aria-current={activeTab === "matches" ? "page" : undefined}
              className={`touch-target rounded-lg px-4 text-xs font-semibold transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeTab === "matches"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("ตารางบอล", "Matches")}
            </Link>
            <Link
              href="/picks"
              aria-current={activeTab === "picks" ? "page" : undefined}
              className={`touch-target rounded-lg px-4 text-xs font-semibold transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeTab === "picks"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("สรุปทรรศนะ", "Picks")}
            </Link>
          </nav>

          {/* Right: Live Pill + Theme Toggle + Language Toggle */}
          <div className="flex items-center gap-1.5">
            {liveCount > 0 && onLiveClick ? (
              <button
                type="button"
                onClick={onLiveClick}
                className="touch-target flex items-center gap-1.5 rounded-full border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] px-3 text-xs font-bold text-[var(--accent-live)] transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-live)]"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-live)]" />
                <span className="font-mono-num">LIVE {liveCount}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? t("สลับเป็นโหมดสว่าง", "Switch to light mode")
                  : t("สลับเป็นโหมดมืด", "Switch to dark mode")
              }
              title={
                theme === "dark"
                  ? t("โหมดสว่าง", "Light mode")
                  : t("โหมดมืด", "Dark mode")
              }
              className="touch-target rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={toggleLang}
              aria-label={t("Switch to English", "เปลี่ยนเป็นภาษาไทย")}
              className="touch-target font-mono-num rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--border-strong)] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              {lang === "th" ? "EN" : "TH"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-4 pb-24 sm:py-5 sm:pb-10">
        {children}
      </main>

      {/* Clean Consumer Footer */}
      <footer className="border-t border-[var(--border-hairline)] py-5 pb-24 text-center text-xs text-[var(--ink-muted)] sm:pb-6">
        <p>{t("meBall · แสดงเวลาประเทศไทย (UTC+7)", "meBall · Times shown in Asia/Bangkok (UTC+7)")}</p>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <Link
          href="/"
          aria-current={activeTab === "matches" ? "page" : undefined}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            activeTab === "matches" ? "text-[var(--accent-pick)]" : "text-[var(--ink-muted)]"
          }`}
        >
          {activeTab === "matches" ? (
            <span className="absolute inset-x-8 top-0 h-0.5 rounded-full bg-[var(--accent-pick)]" />
          ) : null}
          <CalendarDays className="h-4 w-4" />
          <span>{t("ตารางบอล", "Matches")}</span>
        </Link>

        <Link
          href="/picks"
          aria-current={activeTab === "picks" ? "page" : undefined}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            activeTab === "picks" ? "text-[var(--accent-pick)]" : "text-[var(--ink-muted)]"
          }`}
        >
          {activeTab === "picks" ? (
            <span className="absolute inset-x-8 top-0 h-0.5 rounded-full bg-[var(--accent-pick)]" />
          ) : null}
          <Trophy className="h-4 w-4" />
          <span>{t("สรุปทรรศนะ", "Picks")}</span>
        </Link>
      </nav>
    </div>
  );
}
