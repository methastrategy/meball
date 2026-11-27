"use client";

import React from "react";
import { AttackMomentumPoint } from "../types";
import { TrendingUp, Flame } from "lucide-react";

interface Props {
  momentum: AttackMomentumPoint[];
  homeName: string;
  awayName: string;
}

export function AttackMomentumView({ momentum, homeName, awayName }: Props) {
  if (!momentum || momentum.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500 text-xs bg-pitch-card rounded-xl border border-pitch-border">
        Attack momentum data initializing...
      </div>
    );
  }

  return (
    <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-pitch-border/60">
        <div className="flex items-center space-x-2">
          <Flame className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold text-slate-100">Attack Momentum Flow</span>
        </div>
        <span className="text-[11px] text-slate-400 font-mono">0&apos; - 90&apos; In-Play Pressure</span>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between text-[11px] font-semibold px-2">
        <span className="text-sky-400 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" />
          {homeName} Pressure (+Dominance)
        </span>
        <span className="text-rose-400 flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
          {awayName} Pressure (-Dominance)
        </span>
      </div>

      {/* Momentum Bars Graph */}
      <div className="relative h-44 w-full bg-pitch-dark/80 rounded-xl border border-pitch-border/60 p-3 flex items-center justify-between gap-1 overflow-x-auto">
        {/* Zero Centerline */}
        <div className="absolute left-0 right-0 top-1/2 h-0.5 bg-slate-700/60 -translate-y-1/2 pointer-events-none" />

        {momentum.map((pt, i) => {
          const isHomePressure = pt.value >= 0;
          const barHeightPct = Math.min(100, Math.abs(pt.value));

          return (
            <div
              key={i}
              className="flex-1 flex flex-col items-center h-full justify-center group relative cursor-pointer min-w-[28px]"
            >
              {/* Tooltip on Hover */}
              <div className="absolute -top-7 opacity-0 group-hover:opacity-100 transition-opacity bg-pitch-elevated text-white text-[10px] px-2 py-0.5 rounded shadow pointer-events-none z-10 whitespace-nowrap border border-pitch-border">
                {pt.minute}&apos; • {isHomePressure ? homeName : awayName}: {Math.abs(pt.value).toFixed(0)}%
              </div>

              {/* Upper Bar (Home Pressure) */}
              <div className="flex-1 w-full flex items-end justify-center">
                {isHomePressure && (
                  <div
                    className="w-3/4 rounded-t bg-gradient-to-t from-sky-600 to-sky-400 group-hover:brightness-125 transition-all"
                    style={{ height: `${barHeightPct}%` }}
                  />
                )}
              </div>

              {/* Minute Marker */}
              <span className="text-[9px] font-mono text-slate-500 my-0.5 select-none">
                {pt.minute}&apos;
              </span>

              {/* Lower Bar (Away Pressure) */}
              <div className="flex-1 w-full flex items-start justify-center">
                {!isHomePressure && (
                  <div
                    className="w-3/4 rounded-b bg-gradient-to-b from-rose-600 to-rose-400 group-hover:brightness-125 transition-all"
                    style={{ height: `${barHeightPct}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
