"use client";

import { Search, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { LiveMatchItem } from "@/lib/live/schedule";

interface QuickSearchModalProps {
  open: boolean;
  matches: LiveMatchItem[];
  lang: "th" | "en";
  onClose: () => void;
  onSelectMatch: (match: LiveMatchItem) => void;
}

export function QuickSearchModal({
  open,
  matches,
  lang,
  onClose,
  onSelectMatch,
}: QuickSearchModalProps) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return matches.slice(0, 12);
    return matches
      .filter((m) => {
        const hay = `${m.homeName} ${m.homeShort} ${m.awayName} ${m.awayShort} ${m.leagueNameTh} ${m.leagueNameEn} ${m.leagueCode}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [matches, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0
        );
      } else if (e.key === "Enter" && results[activeIdx]) {
        e.preventDefault();
        onSelectMatch(results[activeIdx]);
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, results, activeIdx, onClose, onSelectMatch]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === "th" ? "ค้นหาคู่แข่งขันด่วน" : "Quick match search"}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-16 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === "th"
                ? "พิมพ์ชื่อทีม หรือ ลีก เพื่อเปิด Quant Inspector..."
                : "Type a team or league to open Match Inspector..."
            }
            aria-label={lang === "th" ? "ค้นหาทีมหรือลีก" : "Search team or league"}
            className="h-11 w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === "th" ? "ปิดหน้าต่างค้นหา" : "Close quick search"}
            className="touch-target shrink-0 rounded-lg text-[var(--ink-muted)] transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
              {lang === "th" ? "ไม่พบคู่บอลที่ตรงกับคำค้นหา" : "No matching fixtures found."}
            </div>
          ) : (
            results.map((m, idx) => {
              const isActive = idx === activeIdx;
              const isLive = m.status === "LIVE" || m.status === "HALFTIME";
              return (
                <button
                  key={m.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onSelectMatch(m);
                    onClose();
                  }}
                  className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                    isActive ? "bg-[var(--bg-elevated)]" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                      {m.homeName} <span className="text-[var(--ink-muted)]">vs</span> {m.awayName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                      <span>{lang === "th" ? m.leagueNameTh : m.leagueNameEn}</span>
                      <span className="font-mono-num">
                        {isLive ? m.minuteDisplay : m.status === "FINISHED" ? "FT" : m.kickoffTimeBkk}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {m.verdict.isRecommended ? (
                      <span className="rounded bg-[var(--accent-pick-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-pick)]">
                        {lang === "th" ? "น่าเชียร์" : "PICK"}
                      </span>
                    ) : null}
                    {m.homeScore !== null && m.awayScore !== null ? (
                      <span className="font-mono-num text-xs font-bold text-[var(--ink-primary)]">
                        {m.homeScore}-{m.awayScore}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-muted)] px-4 py-2 text-[11px] text-[var(--ink-muted)]">
          <span>{lang === "th" ? "↑↓ เลือก · Enter เปิดดู · Esc ปิด" : "↑↓ Navigate · Enter Inspect · Esc Close"}</span>
          <span className="font-mono-num">{results.length}/{matches.length}</span>
        </div>
      </div>
    </div>
  );
}
