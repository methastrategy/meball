"use client";

import React from "react";

interface LoadingOverlayProps {
  visible?: boolean;
  labelTh?: string;
  labelEn?: string;
  lang?: "th" | "en";
}

export function LoadingOverlay({
  visible = true,
  labelTh = "กำลังโหลดข้อมูล...",
  labelEn = "Loading...",
  lang = "th",
}: LoadingOverlayProps) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="global-loading-overlay"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--bg-canvas)]/70"
    >
      <div className="flex flex-col items-center gap-3 rounded-none border border-[var(--border-strong)] bg-[var(--bg-surface)] px-7 py-5">
        <span
          aria-hidden="true"
          className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent-pick)]"
        />
        <span className="font-mono-num text-xs font-semibold tracking-wide text-[var(--ink-primary)]">
          {lang === "th" ? labelTh : labelEn}
        </span>
      </div>
    </div>
  );
}

export function CenteredSpinner({ label = "กำลังโหลดข้อมูล..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="route-loading-spinner"
      className="flex min-h-[60vh] w-full items-center justify-center bg-[var(--bg-canvas)] px-4"
    >
      <div className="flex flex-col items-center gap-3 rounded-none border border-[var(--border-strong)] bg-[var(--bg-surface)] px-7 py-5">
        <span
          aria-hidden="true"
          className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent-pick)]"
        />
        <span className="font-mono-num text-xs font-semibold tracking-wide text-[var(--ink-primary)]">
          {label}
        </span>
      </div>
    </div>
  );
}
