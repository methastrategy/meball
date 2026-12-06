"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type ResearchLocale = "en" | "th";
export type DisplayTimezone = "Asia/Bangkok" | "UTC";

interface LocaleContextValue {
  lang: ResearchLocale;
  setLang: (lang: ResearchLocale) => void;
  timezone: DisplayTimezone;
  setTimezone: (tz: DisplayTimezone) => void;
  t: (en: string, th: string) => string;
  formatDateTime: (isoUtc: string) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function ResearchLocaleProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<ResearchLocale>("en");
  const [timezone, setTimezoneState] = useState<DisplayTimezone>("Asia/Bangkok");

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem("meball_lang");
      const savedTz = window.localStorage.getItem("meball_tz");
      if (savedLang === "en" || savedLang === "th") setLangState(savedLang);
      if (savedTz === "Asia/Bangkok" || savedTz === "UTC") setTimezoneState(savedTz);
    } catch {
      // ignore storage access issues
    }
  }, []);

  const setLang = (next: ResearchLocale) => {
    setLangState(next);
    try {
      window.localStorage.setItem("meball_lang", next);
    } catch {
      // ignore
    }
  };

  const setTimezone = (next: DisplayTimezone) => {
    setTimezoneState(next);
    try {
      window.localStorage.setItem("meball_tz", next);
    } catch {
      // ignore
    }
  };

  const t = (en: string, th: string) => (lang === "th" ? th : en);

  const formatDateTime = (isoUtc: string) => {
    try {
      const dt = new Date(isoUtc);
      const formatted = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
        timeZone: timezone,
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(dt);
      return `${formatted} ${timezone === "Asia/Bangkok" ? "ICT" : "UTC"}`;
    } catch {
      return isoUtc;
    }
  };

  return (
    <LocaleContext.Provider value={{ lang, setLang, timezone, setTimezone, t, formatDateTime }}>
      <div lang={lang} className={lang === "th" ? "font-thai" : undefined}>
        {children}
      </div>
    </LocaleContext.Provider>
  );
}

export function useResearchLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    return {
      lang: "en",
      setLang: () => {},
      timezone: "Asia/Bangkok",
      setTimezone: () => {},
      t: (en: string) => en,
      formatDateTime: (iso: string) => iso,
    };
  }
  return ctx;
}
