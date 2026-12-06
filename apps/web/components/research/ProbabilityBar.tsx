import React from "react";

interface ProbabilityBarProps {
  probHome: number;
  probDraw: number;
  probAway: number;
  homeLabel?: string;
  awayLabel?: string;
}

export function ProbabilityBar({
  probHome,
  probDraw,
  probAway,
  homeLabel = "1",
  awayLabel = "2",
}: ProbabilityBarProps) {
  const hPct = Math.round(probHome * 1000) / 10;
  const dPct = Math.round(probDraw * 1000) / 10;
  const aPct = Math.round(probAway * 1000) / 10;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs font-medium tabular-nums">
        <span className="text-emerald-400">
          {homeLabel} {hPct.toFixed(1)}%
        </span>
        <span className="text-amber-300">X {dPct.toFixed(1)}%</span>
        <span className="text-rose-400">
          {awayLabel} {aPct.toFixed(1)}%
        </span>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-pitch-elevated">
        <div
          className="bg-emerald-500 transition-all"
          style={{ width: `${Math.max(0, Math.min(100, probHome * 100))}%` }}
        />
        <div
          className="bg-amber-400 transition-all"
          style={{ width: `${Math.max(0, Math.min(100, probDraw * 100))}%` }}
        />
        <div
          className="bg-rose-500 transition-all"
          style={{ width: `${Math.max(0, Math.min(100, probAway * 100))}%` }}
        />
      </div>
    </div>
  );
}
