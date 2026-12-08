"use client";

import { CalendarDays, ChartNoAxesCombined, Moon, Settings, Star, Sun, Trophy } from "lucide-react";
import Link from "next/link";
import React from "react";
import { useAppPreferences } from "./AppPreferencesProvider";

export type MatchdayView = "matches" | "leagues" | "favorites" | "settings";
interface AppShellProps {
  activeTab: MatchdayView | "picks";
  liveCount?: number;
  onLiveClick?: () => void;
  children: React.ReactNode;
}

export function AppShell({ activeTab, liveCount = 0, onLiveClick, children }: AppShellProps) {
  const { lang, toggleLang, t, theme, toggleTheme } = useAppPreferences();
  const nav = [
    { id: "matches", href: "/", label: t("ผลบอล", "Scores"), icon: CalendarDays },
    { id: "leagues", href: "/?view=leagues", label: t("ลีก", "Leagues"), icon: Trophy },
    { id: "favorites", href: "/?view=favorites", label: t("รายการโปรด", "Favorites"), icon: Star },
    { id: "picks", href: "/picks", label: t("วิเคราะห์", "Analysis"), icon: ChartNoAxesCombined },
    { id: "settings", href: "/?view=settings", label: t("ตั้งค่า", "Settings"), icon: Settings },
  ];
  return (
    <div className="matchday-shell min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 lg:flex">
        <Link href="/" className="mb-10 flex min-h-[44px] items-center gap-3 rounded-lg px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-accent)] font-bold text-[var(--brand-on-accent)]">mB</span>
          <span className="font-display text-xl font-bold tracking-tight">meBall<span className="text-[var(--brand-accent)]">.</span></span>
        </Link>
        <nav aria-label={t("เมนูหลัก", "Main navigation")} className="space-y-1">
          {nav.map(({id, href, label, icon: Icon}) => (
            <Link key={id} href={href} aria-current={activeTab === id ? "page" : undefined}
              className={`flex min-h-[48px] items-center gap-3 rounded-lg px-3 font-medium transition-colors ${activeTab === id ? "bg-[var(--brand-soft)] text-[var(--brand-accent)]" : "text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"}`}>
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />{label}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-2 text-xs text-[var(--ink-muted)]">meBall · Asia/Bangkok</p>
      </aside>
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-56">
        <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
            <Link href="/" className="flex min-h-[44px] min-w-0 items-center gap-2 font-display text-lg font-bold">
              <span className="lg:hidden">meBall<span className="text-[var(--brand-accent)]">.</span></span>
              <span className="hidden lg:inline">{nav.find(item => item.id === activeTab)?.label}</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1">
              {liveCount > 0 && onLiveClick && (
                <button type="button" onClick={onLiveClick} className="touch-target gap-1.5 rounded-lg px-2 text-xs font-bold text-[var(--accent-live)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-live)]" />LIVE {liveCount}
                </button>
              )}
              <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? t("โหมดสว่าง", "Light mode") : t("โหมดมืด", "Dark mode")} className="touch-target rounded-lg hover:bg-[var(--bg-elevated)]">
                {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>
              <button type="button" onClick={toggleLang} aria-label={t("Switch to English", "เปลี่ยนเป็นภาษาไทย")} className="touch-target rounded-lg text-xs font-bold hover:bg-[var(--bg-elevated)]">{lang === "th" ? "EN" : "TH"}</button>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-4 pb-24 sm:px-6 lg:pb-10">{children}</main>
        <footer className="border-t border-[var(--border-hairline)] px-3 py-5 pb-24 text-center text-xs text-[var(--ink-muted)] lg:pb-6">{t("meBall · เวลาประเทศไทย (UTC+7)", "meBall · Asia/Bangkok (UTC+7)")}</footer>
      </div>
      <nav aria-label={t("เมนูมือถือ", "Mobile navigation")} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] lg:hidden">
        {nav.map(({id, href, label, icon: Icon}) => (
          <Link key={id} href={href} aria-current={activeTab === id ? "page" : undefined}
            className={`flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-1 text-center text-[0.6875rem] font-semibold ${activeTab === id ? "text-[var(--brand-accent)]" : "text-[var(--ink-muted)]"}`}>
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="max-w-full break-words">{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
