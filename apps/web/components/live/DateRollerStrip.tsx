"use client";

import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import React, { useMemo } from "react";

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

  if (ymd === yesterdayDate) return { top: lang === "th" ? "เมื่อวาน" : "Yest", bottom: ddmm };
  if (ymd === todayDate) return { top: lang === "th" ? "วันนี้" : "Today", bottom: ddmm };
  if (ymd === tomorrowDate) return { top: lang === "th" ? "พรุ่งนี้" : "Tmrw", bottom: ddmm };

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
  // Clean 5-day window: [-1, 0, +1, +2, +3] around todayDate, or centered [-2..+2] around selectedDate when outside
  const dates = useMemo(() => {
    const windowStart = shiftYmd(todayDate, -1);
    const windowEnd = shiftYmd(todayDate, 3);
    if (selectedDate >= windowStart && selectedDate <= windowEnd) {
      return [-1, 0, 1, 2, 3].map((off) => shiftYmd(todayDate, off));
    }
    return [-2, -1, 0, 1, 2].map((off) => shiftYmd(selectedDate, off));
  }, [todayDate, selectedDate]);

  const isNotToday = selectedDate !== todayDate;

  return (
    <section
      aria-label={lang === "th" ? "แถบเลือกวัน" : "Date navigation"}
      className="flex flex-col gap-2 rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <button
          type="button"
          aria-label={lang === "th" ? "ย้อนกลับ 1 วัน" : "Previous day"}
          onClick={() => onSelectDate(shiftYmd(selectedDate, -1))}
          className="touch-target shrink-0 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[background-color,color,transform] duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="grid min-w-0 flex-1 grid-cols-5 gap-1" role="group" aria-label={lang === "th" ? "เลือกวันด่วน" : "Quick day tabs"}>
          {dates.map((ymd) => {
            const { top, bottom } = formatDayLabel(
              ymd,
              todayDate,
              yesterdayDate,
              tomorrowDate,
              lang
            );
            const isSelected = ymd === selectedDate;
            const isToday = ymd === todayDate;

            return (
              <button
                key={ymd}
                type="button"
                aria-pressed={isSelected}
                aria-label={top}
                onClick={() => onSelectDate(ymd)}
                className={`touch-target flex min-w-0 flex-col items-center justify-center rounded-[2px] px-1.5 py-1.5 transition-[background-color,border-color,color,transform] duration-150 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)] ${
                  isSelected
                    ? "border border-[var(--accent-pick)] bg-[var(--accent-pick)] text-white [&:hover]:opacity-95"
                    : isToday
                      ? "border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)] [&:hover]:bg-[var(--bg-elevated)]"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)]"
                }`}
              >
                <span className="w-full truncate text-center text-[11px] font-semibold leading-tight">
                  {top}
                </span>
                <span
                  className={`font-mono-num text-[10px] leading-tight ${
                    isSelected ? "text-white opacity-90" : "opacity-80"
                  }`}
                >
                  {bottom}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label={lang === "th" ? "ถัดไป 1 วัน" : "Next day"}
          onClick={() => onSelectDate(shiftYmd(selectedDate, 1))}
          className="touch-target shrink-0 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-[background-color,color,transform] duration-150 [&:hover]:bg-[var(--bg-elevated)] [&:hover]:text-[var(--ink-primary)] [&:active]:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Date Picker & Quick Reset (hidden on narrow mobile when on today to save vertical height) */}
      <div
        className={`shrink-0 flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border-hairline)] pt-2 sm:flex sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0 ${
          isNotToday ? "flex" : "hidden"
        }`}
      >
        <span
          title={
            lang === "th"
              ? "วันฟุตบอลไทยนับ 08:00 น. ถึง 07:59 น. ของวันถัดไป"
              : "Thai football day runs 08:00 to 07:59 BKK next day"
          }
          className="font-mono-num hidden rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[10px] font-medium text-[var(--ink-muted)] md:inline-block"
        >
          {lang === "th" ? "ตัดรอบ 08:00 น." : "08:00 BKK"}
        </span>
        {isNotToday ? (
          <button
            type="button"
            onClick={() => onSelectDate(todayDate)}
            className="touch-target gap-1.5 rounded-[2px] border border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] px-2.5 text-xs font-semibold text-[var(--accent-pick)] transition-[background-color,opacity,transform] duration-150 [&:hover]:opacity-95 [&:active]:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-pick)]"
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
          className="font-mono-num min-h-[44px] rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] transition-colors duration-150 focus:border-[var(--accent-pick)] focus:outline-none"
        />
      </div>
    </section>
  );
}
