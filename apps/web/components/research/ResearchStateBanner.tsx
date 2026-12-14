import React from "react";
import { AlertTriangle, Ban, Clock, Database, Loader2 } from "lucide-react";

export type SurfaceState = "loading" | "error" | "empty" | "stale" | "abstain";

interface BannerProps {
  state: SurfaceState;
  title: string;
  message: string;
  reasonCodes?: string[];
}

const STATE_STYLES: Record<
  SurfaceState,
  { border: string; bg: string; text: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  loading: {
    border: "border-[var(--border-hairline)]",
    bg: "bg-[var(--bg-surface)]",
    text: "text-[var(--ink-secondary)]",
    Icon: Loader2,
  },
  error: {
    border: "border-[var(--accent-live-border)]",
    bg: "bg-[var(--accent-live-bg)]",
    text: "text-[var(--accent-live)]",
    Icon: AlertTriangle,
  },
  empty: {
    border: "border-[var(--border-hairline)]",
    bg: "bg-[var(--bg-surface)]",
    text: "text-[var(--ink-secondary)]",
    Icon: Database,
  },
  stale: {
    border: "border-[var(--accent-hdp-border)]",
    bg: "bg-[var(--accent-hdp-bg)]",
    text: "text-[var(--accent-hdp)]",
    Icon: Clock,
  },
  abstain: {
    border: "border-[var(--accent-hdp-border)]",
    bg: "bg-[var(--accent-hdp-bg)]",
    text: "text-[var(--accent-hdp)]",
    Icon: Ban,
  },
};

export function ResearchStateBanner({ state, title, message, reasonCodes }: BannerProps) {
  const cfg = STATE_STYLES[state];
  const Icon = cfg.Icon;

  return (
    <div
      role="status"
      className={`rounded-xl border ${cfg.border} ${cfg.bg} p-4 ${cfg.text}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${state === "loading" ? "animate-spin" : ""}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">{title}</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">{message}</p>
          {reasonCodes && reasonCodes.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {reasonCodes.map((code) => (
                <span
                  key={code}
                  className="font-mono-num rounded border border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-hdp)]"
                >
                  {code}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ProvenanceBadges({
  issuanceMode,
  calibrationStatus,
  isDemo,
}: {
  issuanceMode?: "ISSUED" | "HISTORICAL_REPLAY";
  calibrationStatus?: "UNVALIDATED_RESEARCH" | "CALIBRATED";
  isDemo?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {isDemo ? (
        <span className="rounded border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--accent-live)]">
          DEMO — NOT RECORDED IN FORECAST LEDGER
        </span>
      ) : null}
      {issuanceMode ? (
        <span
          className={`font-mono-num rounded border px-2 py-0.5 text-[11px] font-medium ${
            issuanceMode === "HISTORICAL_REPLAY"
              ? "border-[var(--accent-hdp-border)] bg-[var(--accent-hdp-bg)] text-[var(--accent-hdp)]"
              : "border-[var(--accent-pick-border)] bg-[var(--accent-pick-bg)] text-[var(--accent-pick)]"
          }`}
        >
          {issuanceMode}
        </span>
      ) : null}
      {calibrationStatus ? (
        <span className="font-mono-num rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
          {calibrationStatus}
        </span>
      ) : null}
    </div>
  );
}
