"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type AppLang = "th" | "en";
export type AppTheme = "dark" | "light";

interface AppPreferencesContextValue {
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (th: string, en: string) => string;
  theme: AppTheme;
  toggleTheme: () => void;
  pinnedIds: string[];
  isPinned: (id: string) => boolean;
  togglePin: (id: string) => void;
  clearPinned: () => void;
}

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(null);

const LANG_KEY = "meball-lang";
const THEME_KEY = "meball-theme";
const PINNED_KEY = "meball-pinned";

export function AppPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLang>("th");
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(LANG_KEY);
      if (savedLang === "th" || savedLang === "en") {
        setLangState(savedLang);
        document.documentElement.lang = savedLang;
      }

      const savedTheme = window.localStorage.getItem(THEME_KEY);
      if (savedTheme === "dark" || savedTheme === "light") {
        setThemeState(savedTheme);
        document.documentElement.dataset.theme = savedTheme;
      } else {
        document.documentElement.dataset.theme = "dark";
      }

      const savedPinned = window.localStorage.getItem(PINNED_KEY);
      if (savedPinned) {
        const parsed = JSON.parse(savedPinned);
        if (Array.isArray(parsed)) {
          setPinnedIds(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
    } catch {
      // Ignore storage unavailability
    } finally {
      setHydrated(true);
    }
  }, []);

  const setLang = useCallback((nextLang: AppLang) => {
    setLangState(nextLang);
    document.documentElement.lang = nextLang;
    try {
      window.localStorage.setItem(LANG_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "th" ? "en" : "th");
  }, [lang, setLang]);

  const toggleTheme = useCallback(() => {
    const nextTheme: AppTheme = theme === "dark" ? "light" : "dark";
    setThemeState(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    try {
      window.localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(PINNED_KEY, JSON.stringify(pinnedIds));
    } catch {
      // Ignore storage errors
    }
  }, [pinnedIds, hydrated]);

  const isPinned = useCallback((id: string) => pinnedIds.includes(id), [pinnedIds]);

  const togglePin = useCallback((id: string) => {
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [id, ...prev]));
  }, []);

  const clearPinned = useCallback(() => {
    setPinnedIds([]);
  }, []);

  const t = useCallback((th: string, en: string) => (lang === "th" ? th : en), [lang]);

  const value = useMemo<AppPreferencesContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      t,
      theme,
      toggleTheme,
      pinnedIds,
      isPinned,
      togglePin,
      clearPinned,
    }),
    [lang, setLang, toggleLang, t, theme, toggleTheme, pinnedIds, isPinned, togglePin, clearPinned]
  );

  return <AppPreferencesContext.Provider value={value}>{children}</AppPreferencesContext.Provider>;
}

export function useAppPreferences(): AppPreferencesContextValue {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    throw new Error("useAppPreferences must be used within AppPreferencesProvider");
  }
  return ctx;
}
