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
    border: "border-pitch-border",
    bg: "bg-pitch-card",
    text: "text-slate-300",
    Icon: Loader2,
  },
  error: {
    border: "border-rose-500/40",
    bg: "bg-rose-950/30",
    text: "text-rose-300",
    Icon: AlertTriangle,
  },
  empty: {
    border: "border-pitch-border",
    bg: "bg-pitch-card",
    text: "text-slate-300",
    Icon: Database,
  },
  stale: {
    border: "border-amber-500/40",
    bg: "bg-amber-950/30",
    text: "text-amber-300",
    Icon: Clock,
  },
  abstain: {
    border: "border-amber-500/40",
    bg: "bg-amber-950/25",
    text: "text-amber-200",
    Icon: Ban,
  },
};

export function ResearchStateBanner({ state, title, message, reasonCodes }: BannerProps) {
  const cfg = STATE_STYLES[state];
  const Icon = cfg.Icon;

  return (
    <div
      role="status"
      className={`rounded-lg border ${cfg.border} ${cfg.bg} p-4 ${cfg.text}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${state === "loading" ? "animate-spin" : ""}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-100">{title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">{message}</p>
          {reasonCodes && reasonCodes.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {reasonCodes.map((code) => (
                <span
                  key={code}
                  className="rounded border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 font-mono text-[11px] text-amber-200"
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
        <span className="rounded border border-rose-500/40 bg-rose-950/40 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-rose-300">
          DEMO — NOT RECORDED IN FORECAST LEDGER
        </span>
      ) : null}
      {issuanceMode ? (
        <span
          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
            issuanceMode === "HISTORICAL_REPLAY"
              ? "border-amber-500/40 bg-amber-950/40 text-amber-300"
              : "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
          }`}
        >
          {issuanceMode}
        </span>
      ) : null}
      {calibrationStatus ? (
        <span className="rounded border border-pitch-border bg-pitch-elevated px-2 py-0.5 font-mono text-[11px] text-slate-300">
          {calibrationStatus}
        </span>
      ) : null}
    </div>
  );
}
