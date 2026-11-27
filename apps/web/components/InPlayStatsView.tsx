"use client";

import React from "react";
import { InPlayMatchStatistics } from "../types";

interface Props {
  stats: InPlayMatchStatistics;
  homeName: string;
  awayName: string;
}

interface StatRowProps {
  label: string;
  homeVal: number | string;
  awayVal: number | string;
  homePct: number;
  awayPct: number;
}

function StatRow({ label, homeVal, awayVal, homePct, awayPct }: StatRowProps) {
  const isHomeLeader = Number(homeVal) > Number(awayVal);
  const isAwayLeader = Number(awayVal) > Number(homeVal);

  return (
    <div className="space-y-1.5 py-2 border-b border-pitch-border/40 last:border-b-0">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span className={`font-mono text-sm ${isHomeLeader ? "text-sky-400 font-bold" : "text-slate-300"}`}>
          {homeVal}
        </span>
        <span className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">{label}</span>
        <span className={`font-mono text-sm ${isAwayLeader ? "text-rose-400 font-bold" : "text-slate-300"}`}>
          {awayVal}
        </span>
      </div>

      {/* Dual Comparative Progress Bar */}
      <div className="flex h-2 w-full bg-pitch-dark rounded-full overflow-hidden p-0.5 space-x-1">
        {/* Home Bar (expands to left) */}
        <div className="w-1/2 flex justify-end">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isHomeLeader ? "bg-sky-500" : "bg-sky-900/60"
            }`}
            style={{ width: `${Math.min(100, Math.max(10, homePct))}%` }}
          />
        </div>
        {/* Away Bar (expands to right) */}
        <div className="w-1/2 flex justify-start">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isAwayLeader ? "bg-rose-500" : "bg-rose-900/60"
            }`}
            style={{ width: `${Math.min(100, Math.max(10, awayPct))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function InPlayStatsView({ stats, homeName, awayName }: Props) {
  // Safe ratio calculator
  const calcRatio = (h: number, a: number) => {
    const total = h + a;
    if (total === 0) return { hPct: 50, aPct: 50 };
    return {
      hPct: (h / total) * 100,
      aPct: (a / total) * 100,
    };
  };

  const shotsRatio = calcRatio(stats.shots_home, stats.shots_away);
  const targetRatio = calcRatio(stats.shots_on_target_home, stats.shots_on_target_away);
  const xgRatio = calcRatio(stats.expected_goals_home, stats.expected_goals_away);
  const bigChancesRatio = calcRatio(stats.big_chances_home, stats.big_chances_away);
  const cornersRatio = calcRatio(stats.corners_home, stats.corners_away);
  const foulsRatio = calcRatio(stats.fouls_home, stats.fouls_away);
  const passesRatio = calcRatio(stats.passes_home, stats.passes_away);

  return (
    <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-pitch-border/60 text-xs font-bold text-slate-300">
        <span className="text-sky-400">{homeName}</span>
        <span className="text-[11px] text-slate-500 font-mono tracking-wider">MATCH STATISTICS</span>
        <span className="text-rose-400">{awayName}</span>
      </div>

      {/* Stats List */}
      <div className="space-y-1">
        <StatRow
          label="Ball Possession"
          homeVal={`${stats.possession_home}%`}
          awayVal={`${stats.possession_away}%`}
          homePct={stats.possession_home}
          awayPct={stats.possession_away}
        />
        <StatRow
          label="Expected Goals (xG)"
          homeVal={stats.expected_goals_home.toFixed(2)}
          awayVal={stats.expected_goals_away.toFixed(2)}
          homePct={xgRatio.hPct}
          awayPct={xgRatio.aPct}
        />
        <StatRow
          label="Total Shots"
          homeVal={stats.shots_home}
          awayVal={stats.shots_away}
          homePct={shotsRatio.hPct}
          awayPct={shotsRatio.aPct}
        />
        <StatRow
          label="Shots on Target"
          homeVal={stats.shots_on_target_home}
          awayVal={stats.shots_on_target_away}
          homePct={targetRatio.hPct}
          awayPct={targetRatio.aPct}
        />
        <StatRow
          label="Big Chances Created"
          homeVal={stats.big_chances_home}
          awayVal={stats.big_chances_away}
          homePct={bigChancesRatio.hPct}
          awayPct={bigChancesRatio.aPct}
        />
        <StatRow
          label="Corner Kicks"
          homeVal={stats.corners_home}
          awayVal={stats.corners_away}
          homePct={cornersRatio.hPct}
          awayPct={cornersRatio.aPct}
        />
        <StatRow
          label="Goalkeeper Saves"
          homeVal={stats.goalkeeper_saves_home}
          awayVal={stats.goalkeeper_saves_away}
          homePct={calcRatio(stats.goalkeeper_saves_home, stats.goalkeeper_saves_away).hPct}
          awayPct={calcRatio(stats.goalkeeper_saves_home, stats.goalkeeper_saves_away).aPct}
        />
        <StatRow
          label="Fouls"
          homeVal={stats.fouls_home}
          awayVal={stats.fouls_away}
          homePct={foulsRatio.hPct}
          awayPct={foulsRatio.aPct}
        />
        <StatRow
          label="Pass Accuracy"
          homeVal={`${stats.pass_accuracy_home.toFixed(1)}%`}
          awayVal={`${stats.pass_accuracy_away.toFixed(1)}%`}
          homePct={stats.pass_accuracy_home}
          awayPct={stats.pass_accuracy_away}
        />
      </div>
    </div>
  );
}
