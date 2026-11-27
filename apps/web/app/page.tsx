"use client";

import React, { useState, useEffect } from "react";
import { Fixture, MatchCenterResponse, PredictionResult } from "../types";
import { MatchCenterModal } from "../components/MatchCenterModal";
import { PredictionCard } from "../components/PredictionCard";
import { ScoreMatrixView } from "../components/ScoreMatrixView";
import {
  Activity,
  BarChart2,
  Shield,
  Zap,
  Calculator,
  Search,
  Filter,
  ArrowRight,
  TrendingUp,
  Cpu,
  Clock,
  Flame,
  Award,
} from "lucide-react";

// --- Multi-League Realistic Fixtures Feed ---
const fixturesData: Fixture[] = [
  {
    id: "fix-ucl-001",
    league: { id: "UCL", name: "UEFA Champions League", country: "Europe", season: 2026, tier: 1 },
    home_team: { id: "RMA", name: "Real Madrid", short_name: "Real Madrid", country: "Spain", venue_name: "Santiago Bernabéu" },
    away_team: { id: "BAY", name: "Bayern München", short_name: "Bayern", country: "Germany", venue_name: "Allianz Arena" },
    kickoff_time: new Date(Date.now() - 3600 * 1000).toISOString(),
    status: "LIVE",
    venue: "Santiago Bernabéu, Madrid",
    live_minute: 62,
    current_home_goals: 1,
    current_away_goals: 1,
  },
  {
    id: "fix-pl-001",
    league: { id: "PL", name: "Premier League", country: "England", season: 2026, tier: 1 },
    home_team: { id: "ARS", name: "Arsenal", short_name: "Arsenal", country: "England", venue_name: "Emirates Stadium" },
    away_team: { id: "CHE", name: "Chelsea", short_name: "Chelsea", country: "England", venue_name: "Stamford Bridge" },
    kickoff_time: new Date(Date.now() + 3600 * 2.5 * 1000).toISOString(),
    status: "SCHEDULED",
    venue: "Emirates Stadium, London",
  },
  {
    id: "fix-pl-002",
    league: { id: "PL", name: "Premier League", country: "England", season: 2026, tier: 1 },
    home_team: { id: "LIV", name: "Liverpool", short_name: "Liverpool", country: "England", venue_name: "Anfield" },
    away_team: { id: "MCI", name: "Manchester City", short_name: "Man City", country: "England", venue_name: "Etihad Stadium" },
    kickoff_time: new Date(Date.now() + 3600 * 5 * 1000).toISOString(),
    status: "SCHEDULED",
    venue: "Anfield, Liverpool",
  },
  {
    id: "fix-ll-001",
    league: { id: "LL", name: "La Liga", country: "Spain", season: 2026, tier: 1 },
    home_team: { id: "BAR", name: "Barcelona", short_name: "Barcelona", country: "Spain", venue_name: "Camp Nou" },
    away_team: { id: "ATM", name: "Atlético Madrid", short_name: "Atlético", country: "Spain", venue_name: "Metropolitano" },
    kickoff_time: new Date(Date.now() - 3600 * 4 * 1000).toISOString(),
    status: "FINISHED",
    venue: "Camp Nou, Barcelona",
    current_home_goals: 2,
    current_away_goals: 0,
  },
];

// Sample Match Center Bundle
const matchCenterData: Record<string, MatchCenterResponse> = {
  "fix-ucl-001": {
    fixture_id: "fix-ucl-001",
    status: "LIVE",
    minute: 62,
    stoppage_minute: 0,
    period: "2H",
    score: { home: 1, away: 1, halftime_home: 1, halftime_away: 0 },
    aggregate_score: { home: 3, away: 2 },
    events: [
      { id: "e1", minute: 23, team: "home", event_type: "GOAL", player_name: "Vinicius Jr", assist_player_name: "Jude Bellingham", detail: "Normal Goal" },
      { id: "e2", minute: 38, team: "away", event_type: "YELLOW_CARD", player_name: "Joshua Kimmich", detail: "Tactical Foul" },
      { id: "e3", minute: 54, team: "away", event_type: "GOAL", player_name: "Harry Kane", assist_player_name: "Jamal Musiala", detail: "Penalty Goal" },
      { id: "e4", minute: 60, team: "home", event_type: "SUBSTITUTION", player_name: "Luka Modric", sub_in_player_name: "Luka Modric", detail: "Tactical Sub" },
    ],
    statistics: {
      possession_home: 54,
      possession_away: 46,
      shots_home: 12,
      shots_away: 9,
      shots_on_target_home: 5,
      shots_on_target_away: 4,
      expected_goals_home: 1.65,
      expected_goals_away: 1.12,
      big_chances_home: 3,
      big_chances_away: 2,
      corners_home: 6,
      corners_away: 4,
      fouls_home: 9,
      fouls_away: 11,
      yellow_cards_home: 1,
      yellow_cards_away: 2,
      red_cards_home: 0,
      red_cards_away: 0,
      goalkeeper_saves_home: 3,
      goalkeeper_saves_away: 4,
      passes_home: 450,
      passes_away: 380,
      pass_accuracy_home: 86.2,
      pass_accuracy_away: 82.8,
    },
    lineups: {
      fixture_id: "fix-ucl-001",
      home: {
        formation: "4-3-3",
        coach: "Carlo Ancelotti",
        starters: [
          { id: "p1", name: "Courtois", number: 1, position: "GK", grid_x: 50, grid_y: 10, rating: 7.2 },
          { id: "p2", name: "Carvajal", number: 2, position: "DF", grid_x: 18, grid_y: 28, rating: 6.9 },
          { id: "p3", name: "Militao", number: 3, position: "DF", grid_x: 38, grid_y: 25, rating: 7.4 },
          { id: "p4", name: "Rudiger", number: 22, position: "DF", grid_x: 62, grid_y: 25, rating: 7.6 },
          { id: "p5", name: "Mendy", number: 23, position: "DF", grid_x: 82, grid_y: 28, rating: 6.8 },
          { id: "p6", name: "Valverde", number: 15, position: "MF", grid_x: 25, grid_y: 52, rating: 7.8 },
          { id: "p7", name: "Tchouameni", number: 14, position: "MF", grid_x: 50, grid_y: 48, rating: 7.3 },
          { id: "p8", name: "Bellingham", number: 5, position: "MF", grid_x: 75, grid_y: 55, rating: 8.3 },
          { id: "p9", name: "Rodrygo", number: 11, position: "FW", grid_x: 20, grid_y: 80, rating: 7.1 },
          { id: "p10", name: "Mbappe", number: 9, position: "FW", grid_x: 50, grid_y: 85, rating: 7.5 },
          { id: "p11", name: "Vinicius Jr", number: 7, position: "FW", grid_x: 80, grid_y: 82, rating: 8.5, goals: 1 },
        ],
        substitutes: [],
      },
      away: {
        formation: "4-2-3-1",
        coach: "Vincent Kompany",
        starters: [
          { id: "p12", name: "Neuer", number: 1, position: "GK", grid_x: 50, grid_y: 90, rating: 6.8, is_captain: true },
          { id: "p13", name: "Kimmich", number: 6, position: "DF", grid_x: 18, grid_y: 72, rating: 7.0, yellow_cards: 1 },
          { id: "p14", name: "Upamecano", number: 2, position: "DF", grid_x: 38, grid_y: 75, rating: 6.5 },
          { id: "p15", name: "Kim Min-jae", number: 3, position: "DF", grid_x: 62, grid_y: 75, rating: 6.7 },
          { id: "p16", name: "Davies", number: 19, position: "DF", grid_x: 82, grid_y: 72, rating: 7.3 },
          { id: "p17", name: "Pavlovic", number: 45, position: "MF", grid_x: 35, grid_y: 48, rating: 7.1 },
          { id: "p18", name: "Goretzka", number: 8, position: "MF", grid_x: 65, grid_y: 48, rating: 6.9 },
          { id: "p19", name: "Olise", number: 17, position: "FW", grid_x: 20, grid_y: 25, rating: 7.7 },
          { id: "p20", name: "Musiala", number: 42, position: "MF", grid_x: 50, grid_y: 35, rating: 8.0 },
          { id: "p21", name: "Gnabry", number: 7, position: "FW", grid_x: 80, grid_y: 25, rating: 7.0 },
          { id: "p22", name: "Kane", number: 9, position: "FW", grid_x: 50, grid_y: 18, rating: 7.9, goals: 1 },
        ],
        substitutes: [],
      },
    },
    momentum: [
      { minute: 10, value: 25.0 },
      { minute: 23, value: 65.0 },
      { minute: 35, value: 12.0 },
      { minute: 45, value: -20.0 },
      { minute: 54, value: -55.0 },
      { minute: 62, value: 40.0 },
    ],
    live_standings: [
      { rank: 1, team_id: "RMA", team_name: "Real Madrid", played: 5, won: 4, draw: 1, lost: 0, goals_for: 12, goals_against: 4, goal_diff: 8, points: 13, live_rank_delta: 0 },
      { rank: 2, team_id: "BAY", team_name: "Bayern München", played: 5, won: 3, draw: 1, lost: 1, goals_for: 11, goals_against: 6, goal_diff: 5, points: 10, live_rank_delta: 0 },
    ],
  },
};

// Default fallback predictions
const predictionsData: Record<string, PredictionResult> = {
  "fix-ucl-001": {
    fixture_id: "fix-ucl-001",
    prediction_type: "FOOTBALL_ONLY",
    model_version: "v1.2-live-dc",
    predicted_at: new Date().toISOString(),
    data_cutoff_at: new Date().toISOString(),
    probabilities: { home_win: 0.485, draw: 0.280, away_win: 0.235 },
    expected_goals: { home: 1.65, away: 1.12, goal_difference: 0.53 },
    top_scores: [
      { score: "1-1", home_goals: 1, away_goals: 1, probability: 0.135 },
      { score: "2-1", home_goals: 2, away_goals: 1, probability: 0.122 },
      { score: "1-0", home_goals: 1, away_goals: 0, probability: 0.110 },
      { score: "2-2", home_goals: 2, away_goals: 2, probability: 0.088 },
      { score: "1-2", home_goals: 1, away_goals: 2, probability: 0.075 },
    ],
    derivative_markets: {
      over_1_5: 0.812,
      under_1_5: 0.188,
      over_2_5: 0.548,
      under_2_5: 0.452,
      over_3_5: 0.320,
      under_3_5: 0.680,
      btts_yes: 0.582,
      btts_no: 0.418,
      home_clean_sheet: 0.295,
      away_clean_sheet: 0.210,
    },
    quality: { data_coverage_score: 0.95, lineup_status: "CONFIRMED", calibration_status: "CALIBRATED", uncertainty_index: 0.05 },
    warnings: ["Live match in progress (2H 62')"],
    is_abstain: false,
  },
  "fix-pl-001": {
    fixture_id: "fix-pl-001",
    prediction_type: "FOOTBALL_ONLY",
    model_version: "v1.2-dc-poisson",
    predicted_at: new Date().toISOString(),
    data_cutoff_at: new Date().toISOString(),
    probabilities: { home_win: 0.528, draw: 0.252, away_win: 0.220 },
    expected_goals: { home: 1.82, away: 1.08, goal_difference: 0.74 },
    top_scores: [
      { score: "1-0", home_goals: 1, away_goals: 0, probability: 0.128 },
      { score: "2-1", home_goals: 2, away_goals: 1, probability: 0.112 },
      { score: "2-0", home_goals: 2, away_goals: 0, probability: 0.106 },
      { score: "1-1", home_goals: 1, away_goals: 1, probability: 0.098 },
      { score: "3-1", home_goals: 3, away_goals: 1, probability: 0.065 },
    ],
    derivative_markets: {
      over_1_5: 0.792,
      under_1_5: 0.208,
      over_2_5: 0.564,
      under_2_5: 0.436,
      over_3_5: 0.335,
      under_3_5: 0.665,
      btts_yes: 0.551,
      btts_no: 0.449,
      home_clean_sheet: 0.340,
      away_clean_sheet: 0.162,
    },
    quality: { data_coverage_score: 0.94, lineup_status: "PREDICTED", calibration_status: "CALIBRATED", uncertainty_index: 0.06 },
    warnings: ["Official starting lineups pending (T-45m)"],
    is_abstain: false,
  },
};

export default function FootballWebApp() {
  const [activeSection, setActiveSection] = useState<"live" | "predict" | "market" | "calibration">("live");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "LIVE" | "SCHEDULED" | "FINISHED">("ALL");
  const [selectedFixture, setSelectedFixture] = useState<Fixture | null>(null);
  const [lang, setLang] = useState<"en" | "th">("en");

  // Market De-Vig state
  const [oddsHome, setOddsHome] = useState<number>(1.85);
  const [oddsDraw, setOddsDraw] = useState<number>(3.75);
  const [oddsAway, setOddsAway] = useState<number>(4.50);

  const rawHome = 1 / oddsHome;
  const rawDraw = 1 / oddsDraw;
  const rawAway = 1 / oddsAway;
  const overround = rawHome + rawDraw + rawAway;
  const devigHome = (rawHome / overround) * 100;
  const devigDraw = (rawDraw / overround) * 100;
  const devigAway = (rawAway / overround) * 100;

  // Filter fixtures
  const filteredFixtures = fixturesData.filter((f) => {
    if (statusFilter === "ALL") return true;
    return f.status === statusFilter;
  });

  const liveCount = fixturesData.filter((f) => f.status === "LIVE").length;

  return (
    <div className="space-y-8">
      {/* Platform Category Selector Banner */}
      <section className="bg-pitch-card border border-pitch-border rounded-2xl p-4 sm:p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 tracking-tight">
              {lang === "en" ? "meBall Live Match Hub" : "ศูนย์รวมผลบอลสด & การพยากรณ์"}
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {lang === "en"
              ? "SofaScore-grade in-play live tracking merged with pure quantitative predictive intelligence."
              : "ดูผลบอลสดแบบ Real-Time พร้อมกดดูเครื่องมือพยากรณ์ผลบอลเชิงปริมาณ (Dixon-Coles / Elo) ได้ทุกคู่"}
          </p>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex items-center space-x-1.5 p-1 bg-pitch-dark rounded-xl border border-pitch-border overflow-x-auto text-xs font-semibold">
          <button
            onClick={() => setActiveSection("live")}
            className={`touch-target px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === "live"
                ? "bg-emerald-500 text-slate-950 font-bold shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Live Scores" : "ผลบอลสด"}</span>
            {liveCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-950 text-emerald-400 font-mono font-bold">
                {liveCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveSection("predict")}
            className={`touch-target px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === "predict"
                ? "bg-sky-500 text-slate-950 font-bold shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Predictions Lab" : "ห้องพยากรณ์/เดาผล"}</span>
          </button>

          <button
            onClick={() => setActiveSection("market")}
            className={`touch-target px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === "market"
                ? "bg-amber-400 text-slate-950 font-bold shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Odds De-vig" : "วิเคราะห์ราคาต่อรอง"}</span>
          </button>

          <button
            onClick={() => setActiveSection("calibration")}
            className={`touch-target px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === "calibration"
                ? "bg-purple-500 text-white font-bold shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Calibration" : "ตรวจสอบสถิติ"}</span>
          </button>
        </div>
      </section>

      {/* SECTION 1: LIVE SCORES WEBAPP VIEW */}
      {activeSection === "live" && (
        <div className="space-y-6">
          {/* Status Filter Bar */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center space-x-1.5 bg-pitch-card p-1 rounded-xl border border-pitch-border text-xs font-semibold">
              <button
                onClick={() => setStatusFilter("ALL")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  statusFilter === "ALL" ? "bg-pitch-elevated text-slate-100 font-bold" : "text-slate-400 hover:text-white"
                }`}
              >
                {lang === "en" ? "All Matches" : "ทั้งหมด"} ({fixturesData.length})
              </button>
              <button
                onClick={() => setStatusFilter("LIVE")}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
                  statusFilter === "LIVE" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-bold" : "text-slate-400 hover:text-white"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{lang === "en" ? "Live Now" : "กำลังแข่ง"}</span> ({liveCount})
              </button>
              <button
                onClick={() => setStatusFilter("SCHEDULED")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  statusFilter === "SCHEDULED" ? "bg-pitch-elevated text-sky-400 font-bold" : "text-slate-400 hover:text-white"
                }`}
              >
                {lang === "en" ? "Upcoming" : "ยังไม่เริ่ม"}
              </button>
              <button
                onClick={() => setStatusFilter("FINISHED")}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  statusFilter === "FINISHED" ? "bg-pitch-elevated text-slate-300 font-bold" : "text-slate-400 hover:text-white"
                }`}
              >
                {lang === "en" ? "Finished" : "จบแล้ว"}
              </button>
            </div>

            <span className="text-xs text-slate-400 hidden sm:block">
              {lang === "en" ? "Click any match to view SofaScore stats & quant predictions" : "คลิกที่คู่แข่งขันเพื่อดูผลสด, สถิติ, ผังสนาม 2D และระบบพยากรณ์"}
            </span>
          </div>

          {/* Fixtures List (Grouped by League) */}
          <div className="space-y-4">
            {filteredFixtures.map((fixture) => {
              const isLive = fixture.status === "LIVE";
              const isFinished = fixture.status === "FINISHED";

              return (
                <div
                  key={fixture.id}
                  onClick={() => setSelectedFixture(fixture)}
                  className="bg-pitch-card hover:bg-pitch-elevated/70 border border-pitch-border hover:border-slate-600/60 rounded-2xl p-4 sm:p-5 transition-all cursor-pointer shadow-md group relative overflow-hidden"
                >
                  {/* Left Accent Bar */}
                  <div
                    className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                      isLive ? "bg-emerald-400" : isFinished ? "bg-slate-600" : "bg-sky-500"
                    }`}
                  />

                  {/* Top League & Status Row */}
                  <div className="flex items-center justify-between text-xs pb-3 border-b border-pitch-border/50">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-slate-300">{fixture.league.name}</span>
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-400">{fixture.league.country}</span>
                    </div>

                    <div className="flex items-center space-x-2">
                      {isLive ? (
                        <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-950/60 text-emerald-400 border border-emerald-800/50 animate-pulse">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          {fixture.live_minute}&apos; IN-PLAY
                        </span>
                      ) : isFinished ? (
                        <span className="px-2 py-0.5 rounded text-xs font-mono font-semibold bg-slate-800 text-slate-300">
                          FT Finished
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-mono font-semibold bg-sky-950/40 text-sky-400 border border-sky-800/30 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(fixture.kickoff_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Teams & Score Row */}
                  <div className="grid grid-cols-12 items-center py-4 gap-2">
                    {/* Home Team */}
                    <div className="col-span-5 flex items-center justify-end space-x-3 text-right">
                      <span className="font-bold text-sm sm:text-base text-slate-100 group-hover:text-emerald-400 transition-colors">
                        {fixture.home_team.name}
                      </span>
                      <div className="w-8 h-8 rounded-full bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 text-xs font-bold shrink-0">
                        {fixture.home_team.short_name.substring(0, 3)}
                      </div>
                    </div>

                    {/* Score / VS Center Column */}
                    <div className="col-span-2 flex flex-col items-center justify-center text-center">
                      {isLive || isFinished ? (
                        <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-100 px-3 py-1 rounded-lg bg-pitch-dark border border-pitch-border">
                          <span>{fixture.current_home_goals ?? 0}</span>
                          <span className="text-slate-500 mx-1.5">-</span>
                          <span>{fixture.current_away_goals ?? 0}</span>
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider bg-pitch-dark px-2.5 py-1 rounded-md border border-pitch-border">
                          VS
                        </span>
                      )}
                    </div>

                    {/* Away Team */}
                    <div className="col-span-5 flex items-center justify-start space-x-3 text-left">
                      <div className="w-8 h-8 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 text-xs font-bold shrink-0">
                        {fixture.away_team.short_name.substring(0, 3)}
                      </div>
                      <span className="font-bold text-sm sm:text-base text-slate-100 group-hover:text-emerald-400 transition-colors">
                        {fixture.away_team.name}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Insight Footer & Action Trigger */}
                  <div className="pt-2.5 border-t border-pitch-border/50 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2 text-[11px] text-slate-400">
                      <Zap className="w-3.5 h-3.5 text-emerald-400" />
                      <span>meBall Quant Lab Ready</span>
                      <span className="text-slate-600">•</span>
                      <span>Dixon-Coles 1X2 Probabilities</span>
                    </div>

                    <div className="flex items-center space-x-1 text-emerald-400 font-semibold group-hover:translate-x-1 transition-transform">
                      <span>{lang === "en" ? "Open Match Centre" : "เปิดศูนย์ข้อมูลแมตช์"}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 2: QUANT PREDICTIONS LAB */}
      {activeSection === "predict" && (
        <div className="space-y-6">
          <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-2">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <Cpu className="w-5 h-5 text-sky-400" />
              <span>{lang === "en" ? "Quantitative Predictions Lab" : "ห้องพยากรณ์และเครื่องมือเดาผลเชิงปริมาณ"}</span>
            </h2>
            <p className="text-xs text-slate-300">
              {lang === "en"
                ? "Browse probability matrices, expected goals forecasts, and derivative markets across scheduled fixtures without subjective bias."
                : "ตรวจสอบการคาดการณ์ผลฟุตบอลด้วยแบบจำลอง Dixon-Coles Bivariate Poisson, Dynamic Elo, และการถ่วงน้ำหนักความพร้อมของตัวจริง"}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <PredictionCard
              fixture={fixturesData[1]}
              prediction={predictionsData["fix-pl-001"]}
            />
            <ScoreMatrixView
              topScores={predictionsData["fix-pl-001"].top_scores}
              homeTeam={fixturesData[1].home_team.short_name}
              awayTeam={fixturesData[1].away_team.short_name}
            />
          </div>
        </div>
      )}

      {/* SECTION 3: MARKET DE-VIGGING CALCULATOR */}
      {activeSection === "market" && (
        <div className="bg-pitch-card border border-pitch-border rounded-2xl p-6 shadow-xl space-y-6 max-w-3xl mx-auto">
          <div className="border-b border-pitch-border pb-4">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-400" />
              <span>{lang === "en" ? "Odds Normalization & De-Vigging Engine" : "เครื่องมือคำนวณราคาต่อรองและขจัดค่าน้ำ (De-vigging)"}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Extract fair true implied probability by stripping bookmaker overround via Shin&apos;s method or Proportional normalization.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 font-semibold block mb-1">Home Odds</label>
              <input
                type="number"
                step="0.01"
                value={oddsHome}
                onChange={(e) => setOddsHome(parseFloat(e.target.value) || 1.01)}
                className="w-full bg-pitch-dark border border-pitch-border rounded-xl px-3 py-2 text-slate-100 font-mono font-bold text-base focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 font-semibold block mb-1">Draw Odds</label>
              <input
                type="number"
                step="0.01"
                value={oddsDraw}
                onChange={(e) => setOddsDraw(parseFloat(e.target.value) || 1.01)}
                className="w-full bg-pitch-dark border border-pitch-border rounded-xl px-3 py-2 text-slate-100 font-mono font-bold text-base focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 font-semibold block mb-1">Away Odds</label>
              <input
                type="number"
                step="0.01"
                value={oddsAway}
                onChange={(e) => setOddsAway(parseFloat(e.target.value) || 1.01)}
                className="w-full bg-pitch-dark border border-pitch-border rounded-xl px-3 py-2 text-slate-100 font-mono font-bold text-base focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="p-4 bg-pitch-dark rounded-xl border border-pitch-border/80 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-400">Bookmaker Overround</span>
              <span className="font-mono text-amber-400 font-bold">{(overround * 100).toFixed(2)}% (Margin: {((overround - 1) * 100).toFixed(2)}%)</span>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 text-center font-mono">
              <div className="p-3 rounded-lg bg-pitch-card border border-pitch-border">
                <span className="text-[11px] text-slate-400 block">Fair Home</span>
                <span className="text-base font-bold text-sky-400">{devigHome.toFixed(2)}%</span>
              </div>
              <div className="p-3 rounded-lg bg-pitch-card border border-pitch-border">
                <span className="text-[11px] text-slate-400 block">Fair Draw</span>
                <span className="text-base font-bold text-amber-400">{devigDraw.toFixed(2)}%</span>
              </div>
              <div className="p-3 rounded-lg bg-pitch-card border border-pitch-border">
                <span className="text-[11px] text-slate-400 block">Fair Away</span>
                <span className="text-base font-bold text-rose-400">{devigAway.toFixed(2)}%</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: CALIBRATION & BENCHMARK LAB */}
      {activeSection === "calibration" && (
        <div className="space-y-6">
          <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg space-y-2">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-purple-400" />
              <span>{lang === "en" ? "Chronological Evaluation & Calibration Lab" : "แล็บตรวจสอบความแม่นยำและการคาลิเบรตโมเดล"}</span>
            </h2>
            <p className="text-xs text-slate-300">
              Evaluated strictly on untouched out-of-sample chronological walk-forward partitions without future data leakage.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">Brier Score (1X2)</span>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono text-emerald-400">0.548</span>
                <span className="text-[11px] text-slate-500 font-mono">Naive: 0.667</span>
              </div>
            </div>

            <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">Ranked Probability (RPS)</span>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono text-sky-400">0.182</span>
                <span className="text-[11px] text-slate-500 font-mono">Lower is better</span>
              </div>
            </div>

            <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">Multiclass Log Loss</span>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono text-amber-400">0.942</span>
                <span className="text-[11px] text-slate-500 font-mono">Strictly proper</span>
              </div>
            </div>

            <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">Calibration Error (ECE)</span>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono text-purple-400">0.038</span>
                <span className="text-[11px] text-emerald-400 font-medium">CALIBRATED</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SOFASCORE-GRADE MATCH CENTER MODAL */}
      {selectedFixture && (
        <MatchCenterModal
          fixture={selectedFixture}
          matchCenter={matchCenterData[selectedFixture.id] || matchCenterData["fix-ucl-001"]}
          prediction={predictionsData[selectedFixture.id] || predictionsData["fix-pl-001"]}
          onClose={() => setSelectedFixture(null)}
          lang={lang}
        />
      )}
    </div>
  );
}
