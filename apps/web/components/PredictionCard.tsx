"use client";

import React from "react";
import { PredictionResult, Fixture } from "../types";
import { Shield, Clock, AlertTriangle, TrendingUp } from "lucide-react";

interface Props {
  fixture: Fixture;
  prediction: PredictionResult;
}

export function PredictionCard({ fixture, prediction }: Props) {
  const { probabilities, expected_goals, top_scores, derivative_markets, quality } = prediction;

  const homePct = (probabilities.home_win * 100).toFixed(1);
  const drawPct = (probabilities.draw * 100).toFixed(1);
  const awayPct = (probabilities.away_win * 100).toFixed(1);

  return (
    <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-4">
      {/* Header & Status */}
      <div className="flex items-center justify-between border-b border-pitch-border/60 pb-3">
        <div className="flex items-center space-x-2">
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-pitch-elevated text-slate-300">
            {fixture.league.name}
          </span>
          <span className="text-xs text-slate-500">•</span>
          <span className="text-xs text-slate-400 font-mono">
            {new Date(fixture.kickoff_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-[11px] px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 font-mono">
            {quality.lineup_status}
          </span>
        </div>
      </div>

      {/* Matchup Header */}
      <div className="grid grid-cols-3 items-center text-center">
        <div className="text-left">
          <h4 className="font-bold text-slate-100 text-base">{fixture.home_team.name}</h4>
          <span className="text-xs text-sky-400 font-mono font-medium">xG: {expected_goals.home.toFixed(2)}</span>
        </div>
        <div className="text-center">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">VS</span>
        </div>
        <div className="text-right">
          <h4 className="font-bold text-slate-100 text-base">{fixture.away_team.name}</h4>
          <span className="text-xs text-rose-400 font-mono font-medium">xG: {expected_goals.away.toFixed(2)}</span>
        </div>
      </div>

      {/* 1X2 Probability Segmented Bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-sky-400">Home: {homePct}%</span>
          <span className="text-amber-400">Draw: {drawPct}%</span>
          <span className="text-rose-400">Away: {awayPct}%</span>
        </div>
        <div className="w-full h-3 rounded-full overflow-hidden flex bg-pitch-elevated p-0.5">
          <div
            className="bg-sky-500 h-full rounded-l-full transition-all duration-500"
            style={{ width: `${homePct}%` }}
            title={`Home win: ${homePct}%`}
          />
          <div
            className="bg-amber-500 h-full transition-all duration-500"
            style={{ width: `${drawPct}%` }}
            title={`Draw: ${drawPct}%`}
          />
          <div
            className="bg-rose-500 h-full rounded-r-full transition-all duration-500"
            style={{ width: `${awayPct}%` }}
            title={`Away win: ${awayPct}%`}
          />
        </div>
      </div>

      {/* Derivative Quantitative Markets */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-pitch-border/50 text-xs">
        <div className="bg-pitch-elevated/60 p-2 rounded-lg">
          <span className="text-slate-400 block text-[11px]">Over 2.5 Goals</span>
          <span className="font-mono font-bold text-slate-200">
            {(derivative_markets.over_2_5 * 100).toFixed(1)}%
          </span>
        </div>
        <div className="bg-pitch-elevated/60 p-2 rounded-lg">
          <span className="text-slate-400 block text-[11px]">Under 2.5 Goals</span>
          <span className="font-mono font-bold text-slate-200">
            {(derivative_markets.under_2_5 * 100).toFixed(1)}%
          </span>
        </div>
        <div className="bg-pitch-elevated/60 p-2 rounded-lg">
          <span className="text-slate-400 block text-[11px]">Both Teams Score</span>
          <span className="font-mono font-bold text-slate-200">
            {(derivative_markets.btts_yes * 100).toFixed(1)}%
          </span>
        </div>
        <div className="bg-pitch-elevated/60 p-2 rounded-lg">
          <span className="text-slate-400 block text-[11px]">Data Quality</span>
          <span className="font-mono font-bold text-emerald-400">
            {(quality.data_coverage_score * 100).toFixed(0)}/100
          </span>
        </div>
      </div>
    </div>
  );
}
