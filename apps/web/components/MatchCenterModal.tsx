"use client";

import React, { useState } from "react";
import { Fixture, MatchCenterResponse, PredictionResult } from "../types";
import { TacticalPitchView } from "./TacticalPitchView";
import { MatchEventsTimeline } from "./MatchEventsTimeline";
import { InPlayStatsView } from "./InPlayStatsView";
import { AttackMomentumView } from "./AttackMomentumView";
import { LiveStandingsView } from "./LiveStandingsView";
import { PredictionCard } from "./PredictionCard";
import { ScoreMatrixView } from "./ScoreMatrixView";
import { X, Activity, BarChart2, Users, Flame, Table, Cpu, ShieldAlert } from "lucide-react";

interface Props {
  fixture: Fixture;
  matchCenter: MatchCenterResponse;
  prediction: PredictionResult;
  onClose: () => void;
  lang: "en" | "th";
}

type TabType = "events" | "lineups" | "stats" | "momentum" | "predict" | "standings";

export function MatchCenterModal({ fixture, matchCenter, prediction, onClose, lang }: Props) {
  const [activeTab, setActiveTab] = useState<TabType>("predict");

  const isLive = fixture.status === "LIVE";
  const homeGoals = fixture.current_home_goals ?? matchCenter.score.home;
  const awayGoals = fixture.current_away_goals ?? matchCenter.score.away;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-pitch-dark border border-pitch-border rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Top Header / Close Button */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-pitch-border bg-pitch-card/90">
          <div className="flex items-center space-x-2 text-xs font-semibold text-slate-300">
            <span className="px-2 py-0.5 rounded bg-pitch-elevated text-slate-200 border border-pitch-border">
              {fixture.league.name}
            </span>
            <span>•</span>
            <span className="text-slate-400 font-mono">
              {new Date(fixture.kickoff_time).toLocaleDateString([], { month: "short", day: "numeric" })}
            </span>
            {fixture.venue && <span className="text-slate-500 hidden sm:inline">• {fixture.venue}</span>}
          </div>

          <button
            onClick={onClose}
            className="touch-target p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-pitch-elevated transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Big Scoreboard Banner (SofaScore-Style) */}
        <div className="p-6 bg-gradient-to-b from-pitch-card via-pitch-dark to-pitch-card border-b border-pitch-border">
          <div className="grid grid-cols-7 items-center text-center">
            {/* Home Team */}
            <div className="col-span-3 flex flex-col items-center sm:items-end sm:pr-6 text-center sm:text-right">
              <h3 className="text-lg sm:text-2xl font-black text-slate-100 tracking-tight">
                {fixture.home_team.name}
              </h3>
              <span className="text-xs text-sky-400 font-mono mt-0.5">
                xG: {matchCenter.statistics.expected_goals_home.toFixed(2)}
              </span>
            </div>

            {/* Score & Period Status */}
            <div className="col-span-1 flex flex-col items-center justify-center">
              {isLive ? (
                <div className="flex items-center space-x-1.5 text-xs text-emerald-400 font-mono font-bold bg-emerald-950/60 border border-emerald-800/40 px-2 py-0.5 rounded-full mb-1.5 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>{fixture.live_minute}&apos;</span>
                </div>
              ) : (
                <span className="text-xs text-slate-400 font-mono mb-1.5">
                  {fixture.status}
                </span>
              )}

              {/* Big Score Digits */}
              <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-slate-100 flex items-center space-x-2">
                <span>{homeGoals}</span>
                <span className="text-slate-600 font-sans">-</span>
                <span>{awayGoals}</span>
              </div>

              {matchCenter.aggregate_score && (
                <span className="text-[10px] text-slate-400 font-mono mt-1">
                  Agg: {matchCenter.aggregate_score.home} - {matchCenter.aggregate_score.away}
                </span>
              )}
            </div>

            {/* Away Team */}
            <div className="col-span-3 flex flex-col items-center sm:items-start sm:pl-6 text-center sm:text-left">
              <h3 className="text-lg sm:text-2xl font-black text-slate-100 tracking-tight">
                {fixture.away_team.name}
              </h3>
              <span className="text-xs text-rose-400 font-mono mt-0.5">
                xG: {matchCenter.statistics.expected_goals_away.toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* SofaScore-Style Navigation Tabs */}
        <div className="flex items-center overflow-x-auto border-b border-pitch-border bg-pitch-card px-4 scrollbar-none">
          <button
            onClick={() => setActiveTab("predict")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "predict"
                ? "border-emerald-400 text-emerald-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Cpu className="w-4 h-4 text-emerald-400" />
            <span>{lang === "en" ? "Quant Predictions" : "ระบบทำนายผล (Quant)"}</span>
          </button>

          <button
            onClick={() => setActiveTab("events")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "events"
                ? "border-sky-400 text-sky-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>{lang === "en" ? "Timeline Events" : "ไทม์ไลน์เหตุการณ์"}</span>
          </button>

          <button
            onClick={() => setActiveTab("lineups")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "lineups"
                ? "border-sky-400 text-sky-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{lang === "en" ? "2D Lineups & Ratings" : "ผังสนาม 2D & เรตติ้ง"}</span>
          </button>

          <button
            onClick={() => setActiveTab("stats")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "stats"
                ? "border-sky-400 text-sky-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <BarChart2 className="w-4 h-4" />
            <span>{lang === "en" ? "Match Stats" : "สถิติในเกม"}</span>
          </button>

          <button
            onClick={() => setActiveTab("momentum")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "momentum"
                ? "border-sky-400 text-sky-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>{lang === "en" ? "Attack Momentum" : "กราฟโมเมนตัม"}</span>
          </button>

          <button
            onClick={() => setActiveTab("standings")}
            className={`touch-target px-4 py-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "standings"
                ? "border-sky-400 text-sky-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Table className="w-4 h-4" />
            <span>{lang === "en" ? "Live Standings" : "ตารางคะแนนสด"}</span>
          </button>
        </div>

        {/* Tab Body View */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {activeTab === "predict" && (
            <div className="space-y-6">
              <div className="p-4 bg-emerald-950/20 border border-emerald-500/30 rounded-xl text-xs space-y-1">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" />
                  meBall Quantitative Forecasting Core (M4 Dixon-Coles + M1 Elo)
                </span>
                <p className="text-slate-300">
                  {lang === "en"
                    ? "Mathematical joint probability mass function derived from time-decay opponent form residuals and player availability. Fully decoupled from subjective opinion."
                    : "คำนวณผ่านฟังก์ชันความน่าจะเป็นร่วม Dixon-Coles Bivariate Poisson ปราศจากความรู้สึกและการเสกตัวเลขปลอม"}
                </p>
              </div>

              <PredictionCard fixture={fixture} prediction={prediction} />
              <ScoreMatrixView
                topScores={prediction.top_scores}
                homeTeam={fixture.home_team.short_name}
                awayTeam={fixture.away_team.short_name}
              />
            </div>
          )}

          {activeTab === "events" && (
            <MatchEventsTimeline
              events={matchCenter.events}
              homeName={fixture.home_team.name}
              awayName={fixture.away_team.name}
            />
          )}

          {activeTab === "lineups" && (
            <TacticalPitchView
              lineups={matchCenter.lineups}
              homeName={fixture.home_team.name}
              awayName={fixture.away_team.name}
            />
          )}

          {activeTab === "stats" && (
            <InPlayStatsView
              stats={matchCenter.statistics}
              homeName={fixture.home_team.name}
              awayName={fixture.away_team.name}
            />
          )}

          {activeTab === "momentum" && (
            <AttackMomentumView
              momentum={matchCenter.momentum}
              homeName={fixture.home_team.name}
              awayName={fixture.away_team.name}
            />
          )}

          {activeTab === "standings" && (
            <LiveStandingsView
              standings={matchCenter.live_standings}
              activeHomeId={fixture.home_team.id}
              activeAwayId={fixture.away_team.id}
            />
          )}
        </div>
      </div>
    </div>
  );
}
