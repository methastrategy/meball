"use client";

import { BarChart3, CalendarDays, Moon, Search, Sun, Trophy } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useEffect, useState } from "react";
import { useAppPreferences } from "./AppPreferencesProvider";
import { LoadingOverlay } from "./LoadingOverlay";

interface AppShellProps {
  activeTab: "matches" | "picks" | "research";
  liveCount?: number;
  onLiveClick?: () => void;
  onOpenSearch?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  liveCount = 0,
  onLiveClick,
  onOpenSearch,
  children,
}: AppShellProps) {
  const { lang, toggleLang, t, theme, toggleTheme } = useAppPreferences();
  const pathname = usePathname();
  const [isNavigating, setIsNavigating] = useState(false);

  useEffect(() => {
    setIsNavigating(false);
  }, [pathname]);

  useEffect(() => {
    const onPageShow = () => setIsNavigating(false);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (!isNavigating) return;
    const timer = setTimeout(() => setIsNavigating(false), 8000);
    return () => clearTimeout(timer);
  }, [isNavigating]);

  const handleNavClick = (targetHref: string) => {
    if (pathname !== targetHref) {
      setIsNavigating(true);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] transition-[background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
      {/* Compact 56px Sticky Topbar */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-3 px-4">
          {/* Left: Brand */}
          <Link
            href="/"
            prefetch={true}
            onClick={() => handleNavClick("/")}
            className="touch-target flex items-center gap-2.5 rounded-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            <span className="font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-xs font-bold text-[var(--accent-pick)]">
              mB
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold leading-tight tracking-tight text-[var(--ink-primary)] sm:text-base">
                meBall
              </p>
              <p className="hidden text-[11px] leading-tight text-[var(--ink-muted)] md:block">
                {t("ตารางบอลสด & Quant Workstation", "Live Football Quant Workstation")}
              </p>
            </div>
          </Link>

          {/* Center: Desktop 3-Tab Segmented Navigation */}
          <nav
            aria-label="Main"
            className="hidden items-center gap-0.5 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5 sm:flex"
          >
            <Link
              href="/"
              prefetch={true}
              onClick={() => handleNavClick("/")}
              aria-current={activeTab === "matches" ? "page" : undefined}
              className={`inline-flex min-h-[36px] items-center rounded-[2px] px-3.5 text-xs font-semibold transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeTab === "matches"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("ตารางบอล", "Matches")}
            </Link>
            <Link
              href="/picks"
              prefetch={true}
              onClick={() => handleNavClick("/picks")}
              aria-current={activeTab === "picks" ? "page" : undefined}
              className={`inline-flex min-h-[36px] items-center rounded-[2px] px-3.5 text-xs font-semibold transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeTab === "picks"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("สรุปทรรศนะ", "Picks")}
            </Link>
            <Link
              href="/performance"
              prefetch={true}
              onClick={() => handleNavClick("/performance")}
              aria-current={activeTab === "research" ? "page" : undefined}
              className={`inline-flex min-h-[36px] items-center rounded-[2px] px-3.5 text-xs font-semibold transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                activeTab === "research"
                  ? "bg-[var(--accent-pick)] text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t("สถิติระบบ", "Stats")}
            </Link>
          </nav>

          {/* Right: Ctrl+K + Live Pill + Theme Toggle + Language Toggle */}
          <div className="flex items-center gap-1.5">
            {onOpenSearch ? (
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label={t("ค้นหาด่วน (Ctrl+K)", "Quick search (Ctrl+K)")}
                className="touch-target gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-muted)] transition-[border-color,color,transform] duration-150 [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{t("ค้นหา", "Search")}</span>
                <kbd className="font-mono-num hidden rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)] md:inline">
                  Ctrl+K
                </kbd>
              </button>
            ) : null}

            {liveCount > 0 && onLiveClick ? (
              <button
                type="button"
                onClick={onLiveClick}
                className="touch-target flex items-center gap-1.5 rounded-[2px] border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] px-3 text-xs font-bold text-[var(--accent-live)] transition-[opacity,transform] duration-150 [&:hover]:opacity-90 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-live)]"
              >
                <span className="h-1.5 w-1.5 animate-pulse bg-[var(--accent-live)]" />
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
              className="touch-target rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={toggleLang}
              aria-label={t("Switch to English", "เปลี่ยนเป็นภาษาไทย")}
              className="touch-target font-mono-num rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [&:hover]:border-[var(--border-strong)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
            >
              {lang === "th" ? "EN" : "TH"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-4 pb-24 sm:py-5 sm:pb-10">
        {children}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[var(--border-hairline)] py-4 pb-24 text-center text-xs text-[var(--ink-muted)] sm:pb-5">
        <p>
          {t(
            "meBall · Precision Football Quant Workstation · เวลาประเทศไทย (UTC+7)",
            "meBall · Precision Football Quant Workstation · Asia/Bangkok (UTC+7)"
          )}
        </p>
      </footer>

      {/* Mobile Bottom 3-Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <Link
          href="/"
          prefetch={true}
          onClick={() => handleNavClick("/")}
          aria-current={activeTab === "matches" ? "page" : undefined}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            activeTab === "matches" ? "text-[var(--accent-pick)]" : "text-[var(--ink-muted)]"
          }`}
        >
          {activeTab === "matches" ? (
            <span className="absolute inset-x-6 top-0 h-0.5 bg-[var(--accent-pick)]" />
          ) : null}
          <CalendarDays className="h-4 w-4" />
          <span>{t("ตารางบอล", "Matches")}</span>
        </Link>

        <Link
          href="/picks"
          prefetch={true}
          onClick={() => handleNavClick("/picks")}
          aria-current={activeTab === "picks" ? "page" : undefined}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            activeTab === "picks" ? "text-[var(--accent-pick)]" : "text-[var(--ink-muted)]"
          }`}
        >
          {activeTab === "picks" ? (
            <span className="absolute inset-x-6 top-0 h-0.5 bg-[var(--accent-pick)]" />
          ) : null}
          <Trophy className="h-4 w-4" />
          <span>{t("สรุปทรรศนะ", "Picks")}</span>
        </Link>

        <Link
          href="/performance"
          prefetch={true}
          onClick={() => handleNavClick("/performance")}
          aria-current={activeTab === "research" ? "page" : undefined}
          className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
            activeTab === "research" ? "text-[var(--accent-pick)]" : "text-[var(--ink-muted)]"
          }`}
        >
          {activeTab === "research" ? (
            <span className="absolute inset-x-6 top-0 h-0.5 bg-[var(--accent-pick)]" />
          ) : null}
          <BarChart3 className="h-4 w-4" />
          <span>{t("สถิติระบบ", "Stats")}</span>
        </Link>
      </nav>

      <LoadingOverlay
        visible={isNavigating}
        lang={lang}
        labelTh="กำลังเปลี่ยนหน้า..."
        labelEn="Loading page..."
      />
    </div>
  );
}
