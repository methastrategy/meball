"use client";

import React from "react";
import { MatchLineupsResponse, PlayerPitchPosition } from "../types";
import { Shield, User, Award } from "lucide-react";

interface Props {
  lineups: MatchLineupsResponse;
  homeName: string;
  awayName: string;
}

function getRatingBadgeColor(rating?: number | null): string {
  if (!rating) return "bg-slate-700 text-slate-300";
  if (rating >= 7.5) return "bg-emerald-500 text-slate-950 font-bold";
  if (rating >= 6.8) return "bg-sky-500 text-slate-950 font-bold";
  if (rating >= 6.0) return "bg-amber-400 text-slate-950 font-semibold";
  return "bg-rose-500 text-white font-semibold";
}

function PlayerNode({ player, isHome }: { player: PlayerPitchPosition; isHome: boolean }) {
  const ratingColor = getRatingBadgeColor(player.rating);

  return (
    <div
      className="absolute transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer"
      style={{
        left: `${player.grid_x}%`,
        top: `${player.grid_y}%`,
      }}
    >
      {/* Jersey circle with number */}
      <div className="relative">
        <div
          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-black shadow-md transition-transform group-hover:scale-110 ${
            isHome
              ? "bg-sky-600 border-sky-300 text-white"
              : "bg-rose-600 border-rose-300 text-white"
          }`}
        >
          {player.number}
        </div>

        {/* Live Rating Badge (SofaScore style) */}
        {player.rating && (
          <span
            className={`absolute -bottom-1 -right-2 text-[10px] px-1 py-0.2 rounded-full shadow border border-slate-900 ${ratingColor}`}
          >
            {player.rating.toFixed(1)}
          </span>
        )}

        {/* Goals / Cards Indicators */}
        {(player.goals ?? 0) > 0 && (
          <span className="absolute -top-1 -right-1 text-[9px] bg-amber-400 text-slate-950 px-1 rounded-full font-black">
            ⚽{(player.goals ?? 0) > 1 ? player.goals : ""}
          </span>
        )}
        {(player.yellow_cards ?? 0) > 0 && (
          <span className="absolute -top-1 -left-1 w-2.5 h-3.5 bg-yellow-400 rounded-sm border border-slate-900" />
        )}
      </div>

      {/* Player name */}
      <span className="mt-1 text-[11px] font-semibold text-slate-200 bg-pitch-dark/80 px-1.5 py-0.5 rounded backdrop-blur max-w-[85px] truncate text-center">
        {player.name}
        {player.is_captain && " (C)"}
      </span>
    </div>
  );
}

export function TacticalPitchView({ lineups, homeName, awayName }: Props) {
  const { home, away } = lineups;

  return (
    <div className="space-y-6">
      {/* Formation Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-pitch-card border border-pitch-border rounded-xl text-xs font-semibold">
        <div className="flex items-center space-x-2">
          <span className="w-3 h-3 rounded-full bg-sky-500" />
          <span className="text-slate-100 font-bold">{homeName}</span>
          <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 font-mono border border-sky-500/20">
            {home.formation}
          </span>
          {home.coach && <span className="text-slate-400 text-[11px]">Mgr: {home.coach}</span>}
        </div>

        <div className="flex items-center space-x-2">
          {away.coach && <span className="text-slate-400 text-[11px]">Mgr: {away.coach}</span>}
          <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 font-mono border border-rose-500/20">
            {away.formation}
          </span>
          <span className="text-slate-100 font-bold">{awayName}</span>
          <span className="w-3 h-3 rounded-full bg-rose-500" />
        </div>
      </div>

      {/* 2D Football Pitch */}
      <div className="relative w-full aspect-[4/5] sm:aspect-[16/11] max-w-2xl mx-auto rounded-2xl overflow-hidden border-2 border-emerald-600/40 shadow-2xl bg-gradient-to-b from-emerald-950 via-[#0d2a1b] to-emerald-950">
        {/* Grass Stripes Pattern */}
        <div className="absolute inset-0 opacity-15 bg-[repeating-linear-gradient(0deg,#000_0px,#000_30px,transparent_30px,transparent_60px)] pointer-events-none" />

        {/* Pitch Chalk Lines */}
        <div className="absolute inset-3 border-2 border-white/20 rounded-lg pointer-events-none">
          {/* Halfway Line */}
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-white/20 -translate-y-1/2" />
          {/* Center Circle */}
          <div className="absolute top-1/2 left-1/2 w-28 h-28 border-2 border-white/20 rounded-full -translate-x-1/2 -translate-y-1/2" />
          {/* Center Spot */}
          <div className="absolute top-1/2 left-1/2 w-2 h-2 bg-white/30 rounded-full -translate-x-1/2 -translate-y-1/2" />

          {/* Top Penalty Box (Home) */}
          <div className="absolute top-0 left-1/2 w-48 h-20 border-2 border-t-0 border-white/20 -translate-x-1/2" />
          <div className="absolute top-0 left-1/2 w-24 h-8 border-2 border-t-0 border-white/20 -translate-x-1/2" />

          {/* Bottom Penalty Box (Away) */}
          <div className="absolute bottom-0 left-1/2 w-48 h-20 border-2 border-b-0 border-white/20 -translate-x-1/2" />
          <div className="absolute bottom-0 left-1/2 w-24 h-8 border-2 border-b-0 border-white/20 -translate-x-1/2" />
        </div>

        {/* Home Starters (Top Half) */}
        {home.starters.map((player) => (
          <PlayerNode key={player.id} player={player} isHome={true} />
        ))}

        {/* Away Starters (Bottom Half) */}
        {away.starters.map((player) => (
          <PlayerNode key={player.id} player={player} isHome={false} />
        ))}
      </div>

      {/* Ratings Guide Legend */}
      <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400 pt-1">
        <span>SofaScore-Style Live Ratings:</span>
        <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold">7.5+ Outstanding</span>
        <span className="px-2 py-0.5 rounded bg-sky-500 text-slate-950 font-bold">6.8 - 7.4 Good</span>
        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-semibold">6.0 - 6.7 Average</span>
        <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-semibold">&lt; 6.0 Below Average</span>
      </div>
    </div>
  );
}
