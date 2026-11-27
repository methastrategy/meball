"use client";

import React from "react";
import { LiveStandingsRow } from "../types";
import { ArrowUp, ArrowDown, Minus } from "lucide-react";

interface Props {
  standings: LiveStandingsRow[];
  activeHomeId?: string;
  activeAwayId?: string;
}

export function LiveStandingsView({ standings, activeHomeId, activeAwayId }: Props) {
  if (!standings || standings.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500 text-xs bg-pitch-card rounded-xl border border-pitch-border">
        Live standings table initializing...
      </div>
    );
  }

  return (
    <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-pitch-border/60">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs font-bold text-slate-100">Virtual In-Play Live Table</span>
        </div>
        <span className="text-[11px] text-emerald-400 font-mono">Real-Time Points & GD</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-pitch-border/80 text-[11px] text-slate-400 font-mono">
              <th className="py-2 px-1 text-center">#</th>
              <th className="py-2 px-2">Team</th>
              <th className="py-2 px-1 text-center">P</th>
              <th className="py-2 px-1 text-center">W</th>
              <th className="py-2 px-1 text-center">D</th>
              <th className="py-2 px-1 text-center">L</th>
              <th className="py-2 px-1 text-center">GD</th>
              <th className="py-2 px-2 text-right font-bold text-slate-200">PTS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pitch-border/40 font-mono text-[11px]">
            {standings.map((row) => {
              const isMatchTeam = row.team_id === activeHomeId || row.team_id === activeAwayId;

              return (
                <tr
                  key={row.team_id}
                  className={`hover:bg-pitch-elevated/50 transition-colors ${
                    isMatchTeam ? "bg-sky-950/20 font-bold" : ""
                  }`}
                >
                  {/* Rank with Live Delta */}
                  <td className="py-2.5 px-1 text-center font-bold">
                    <div className="flex items-center justify-center space-x-1">
                      <span className={row.rank <= 4 ? "text-emerald-400" : "text-slate-400"}>
                        {row.rank}
                      </span>
                      {row.live_rank_delta > 0 && <ArrowUp className="w-3 h-3 text-emerald-400" />}
                      {row.live_rank_delta < 0 && <ArrowDown className="w-3 h-3 text-rose-400" />}
                    </div>
                  </td>

                  {/* Team Name */}
                  <td className="py-2.5 px-2 font-sans font-semibold text-slate-200 truncate max-w-[140px]">
                    {row.team_name}
                  </td>

                  <td className="py-2.5 px-1 text-center text-slate-400">{row.played}</td>
                  <td className="py-2.5 px-1 text-center text-slate-300">{row.won}</td>
                  <td className="py-2.5 px-1 text-center text-slate-300">{row.draw}</td>
                  <td className="py-2.5 px-1 text-center text-slate-300">{row.lost}</td>
                  <td className="py-2.5 px-1 text-center text-slate-300">
                    {row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-slate-100 text-xs">
                    {row.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
