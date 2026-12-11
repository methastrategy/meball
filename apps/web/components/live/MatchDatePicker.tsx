"use client";

import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";

interface MatchDatePickerProps {
  selectedDate: string;
  todayDate: string;
  yesterdayDate: string;
  tomorrowDate: string;
  lang: "th" | "en";
  onSelectDate: (dateYmd: string) => void;
}

function shiftDate(date: string, days: number) {
  const utc = new Date(`${date}T00:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function MatchDatePicker({
  selectedDate,
  todayDate,
  yesterdayDate,
  tomorrowDate,
  lang,
  onSelectDate,
}: MatchDatePickerProps) {
  const th = lang === "th";
  const days = [
    { date: yesterdayDate, label: th ? "เมื่อวาน" : "Yesterday" },
    { date: todayDate, label: th ? "วันนี้" : "Today" },
    { date: tomorrowDate, label: th ? "พรุ่งนี้" : "Tomorrow" },
  ];

  const arrowClass = "touch-target shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]";

  return (
    <section
      aria-label={th ? "เลือกวันแข่งขัน" : "Match date"}
      className="grid min-w-0 gap-2 sm:grid-cols-[1fr_auto] sm:items-center"
    >
      <div className="sport-segments grid grid-cols-3">
        {days.map(({ date, label }) => (
          <button
            key={date}
            type="button"
            aria-label={label}
            aria-pressed={date === selectedDate}
            onClick={() => onSelectDate(date)}
            className="touch-target flex-col px-1 py-1"
          >
            <span className="text-xs font-semibold">{label}</span>
            <span className="font-mono-num text-[11px]">{date.slice(8, 10)}/{date.slice(5, 7)}</span>
          </button>
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-1.5 sm:w-80">
        <button
          type="button"
          aria-label={th ? "ย้อนกลับ 1 วัน" : "Previous day"}
          onClick={() => onSelectDate(shiftDate(selectedDate, -1))}
          className={arrowClass}
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </button>
        <input
          type="date"
          aria-label={th ? "เลือกวันที่" : "Pick date"}
          value={selectedDate}
          min="1900-01-01"
          max="2100-12-31"
          onChange={(event) => {
            if (event.target.value && event.target.validity.valid) onSelectDate(event.target.value);
          }}
          className="font-mono-num block min-h-11 w-0 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--ink-primary)]"
        />
        <button
          type="button"
          aria-label={th ? "ถัดไป 1 วัน" : "Next day"}
          onClick={() => onSelectDate(shiftDate(selectedDate, 1))}
          className={arrowClass}
        >
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
        {selectedDate !== todayDate ? (
          <button
            type="button"
            aria-label={th ? "กลับวันนี้" : "Back to today"}
            onClick={() => onSelectDate(todayDate)}
            className="touch-target rounded-full px-2 text-xs font-semibold text-[var(--accent-pick)]"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
