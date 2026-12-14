"use client";

import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";

interface DateRollerStripProps {
  selectedDate: string;
  todayDate: string;
  yesterdayDate: string;
  tomorrowDate: string;
  lang: "th" | "en";
  onSelectDate: (dateYmd: string) => void;
}

function shiftYmd(ymd: string, offsetDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + offsetDays * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function formatDayLabel(
  ymd: string,
  todayDate: string,
  yesterdayDate: string,
  tomorrowDate: string,
  lang: "th" | "en"
): { top: string; bottom: string } {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const ddmm = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;

  if (ymd === yesterdayDate) return { top: lang === "th" ? "เมื่อวาน" : "Yesterday", bottom: ddmm };
  if (ymd === todayDate) return { top: lang === "th" ? "วันนี้" : "Today", bottom: ddmm };
  if (ymd === tomorrowDate) return { top: lang === "th" ? "พรุ่งนี้" : "Tomorrow", bottom: ddmm };

  const weekday = new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
  return { top: weekday, bottom: ddmm };
}

export function DateRollerStrip({
  selectedDate,
  todayDate,
  yesterdayDate,
  tomorrowDate,
  lang,
  onSelectDate,
}: DateRollerStripProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const dragState = useRef<{ isDown: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });
  const [dragging, setDragging] = useState(false);

  // Build 15-day roller window (-7 to +7 around todayDate, or around selectedDate if outside)
  const dates = useMemo(() => {
    const base =
      selectedDate < shiftYmd(todayDate, -7) || selectedDate > shiftYmd(todayDate, 7)
        ? selectedDate
        : todayDate;
    return Array.from({ length: 15 }, (_, idx) => shiftYmd(base, idx - 7));
  }, [todayDate, selectedDate]);

  // Smoothly center active date pill in the roller track
  useEffect(() => {
    const el = itemRefs.current[selectedDate];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [selectedDate]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (!track || e.pointerType === "touch") return;
    dragState.current = {
      isDown: true,
      startX: e.clientX,
      scrollLeft: track.scrollLeft,
      moved: false,
    };
    setDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (!track || !dragState.current.isDown) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 5) {
      dragState.current.moved = true;
    }
    track.scrollLeft = dragState.current.scrollLeft - dx;
  }

  function handlePointerUp() {
    if (!dragState.current.isDown) return;
    dragState.current.isDown = false;
    setDragging(false);
    setTimeout(() => {
      dragState.current.moved = false;
    }, 50);
  }

  const selectedIndex = dates.indexOf(selectedDate);
  const isNotToday = selectedDate !== todayDate;

  return (
    <section
      aria-label={lang === "th" ? "แถบเลือกวันแบบเลื่อน" : "Date roller"}
      className="flex flex-col gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {/* Left Arrow Button */}
        <button
          type="button"
          aria-label={lang === "th" ? "ย้อนกลับ 1 วัน" : "Previous day"}
          onClick={() => onSelectDate(shiftYmd(selectedDate, -1))}
          className="touch-target shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[transform,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [&:hover]:border-[var(--accent-pick-border)] [&:hover]:text-[var(--accent-pick)] [&:active]:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {/* Roller Wheel Track with Edge Fade */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[var(--bg-surface)] to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-[var(--bg-surface)] to-transparent" />

          <div
            ref={trackRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className={`no-scrollbar flex snap-x snap-mandatory items-center gap-1.5 overflow-x-auto px-4 py-1 select-none ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {dates.map((ymd, idx) => {
              const active = ymd === selectedDate;
              const dist = selectedIndex >= 0 ? Math.abs(idx - selectedIndex) : 2;
              const wheelScale = active
                ? "scale-105 opacity-100"
                : dist === 1
                  ? "scale-95 opacity-90"
                  : "scale-90 opacity-65";
              const { top, bottom } = formatDayLabel(ymd, todayDate, yesterdayDate, tomorrowDate, lang);

              return (
                <button
                  key={ymd}
                  ref={(node) => {
                    itemRefs.current[ymd] = node;
                  }}
                  type="button"
                  aria-label={top}
                  aria-pressed={active}
                  onClick={() => {
                    if (dragState.current.moved) return;
                    onSelectDate(ymd);
                  }}
                  className={`touch-target shrink-0 snap-center flex-col rounded-lg px-3.5 py-1.5 transition-[transform,opacity,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] [&:active]:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${wheelScale} ${
                    active
                      ? "bg-[var(--accent-pick)] text-white [&:hover]:opacity-95"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:border-[var(--border-strong)] [&:hover]:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="text-xs font-bold leading-tight">{top}</span>
                  <span
                    className={`font-mono-num text-[10px] leading-tight ${
                      active ? "text-white/90" : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {bottom}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Arrow Button */}
        <button
          type="button"
          aria-label={lang === "th" ? "ถัดไป 1 วัน" : "Next day"}
          onClick={() => onSelectDate(shiftYmd(selectedDate, 1))}
          className="touch-target shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[transform,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [&:hover]:border-[var(--accent-pick-border)] [&:hover]:text-[var(--accent-pick)] [&:active]:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Contextual Jump-to-Today + Native Calendar Picker */}
      <div className="flex shrink-0 items-center justify-end gap-1.5">
        {isNotToday ? (
          <button
            type="button"
            onClick={() => onSelectDate(todayDate)}
            className="touch-target gap-1.5 rounded-lg border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-3 text-xs font-semibold text-[var(--accent-pick)] transition-[opacity,transform] duration-150 [&:hover]:opacity-90 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{lang === "th" ? "กลับวันนี้" : "Today"}</span>
          </button>
        ) : null}

        <input
          type="date"
          aria-label={lang === "th" ? "เลือกวันที่" : "Pick date"}
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) onSelectDate(e.target.value);
          }}
          className="touch-target font-mono-num rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        />
      </div>
    </section>
  );
}
