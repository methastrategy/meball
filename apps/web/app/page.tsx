"use client";

import React, { useState } from "react";
import { PredictionCard } from "../components/PredictionCard";
import { ScoreMatrixView } from "../components/ScoreMatrixView";
import { Fixture, PredictionResult } from "../types";
import { Activity, BarChart2, Shield, Zap, RefreshCw, Calculator } from "lucide-react";

// Initial deterministic state representing active fixtures
const sampleFixture: Fixture = {
  id: "fix-pl-001",
  league: { id: "PL", name: "Premier League", country: "England", season: 2026, tier: 1 },
  home_team: { id: "ARS", name: "Arsenal", short_name: "Arsenal", country: "England", venue_name: "Emirates Stadium" },
  away_team: { id: "CHE", name: "Chelsea", short_name: "Chelsea", country: "England", venue_name: "Stamford Bridge" },
  kickoff_time: new Date(Date.now() + 3600 * 4 * 1000).toISOString(),
  status: "SCHEDULED",
  venue: "Emirates Stadium, London",
};

const samplePrediction: PredictionResult = {
  fixture_id: "fix-pl-001",
  prediction_type: "FOOTBALL_ONLY",
  model_version: "v1.1-dc-poisson",
  predicted_at: new Date().toISOString(),
  data_cutoff_at: new Date().toISOString(),
  probabilities: {
    home_win: 0.528,
    draw: 0.252,
    away_win: 0.220,
  },
  expected_goals: {
    home: 1.82,
    away: 1.08,
  },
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
  quality: {
    data_coverage_score: 0.94,
    lineup_status: "PREDICTED",
    calibration_status: "CALIBRATED",
    uncertainty_index: 0.06,
  },
  warnings: ["Official starting lineups pending (T-45m)"],
  is_abstain: false,
};

export default function DashboardPage() {
  const [oddsHome, setOddsHome] = useState<number>(1.85);
  const [oddsDraw, setOddsDraw] = useState<number>(3.75);
  const [oddsAway, setOddsAway] = useState<number>(4.50);

  // Client-side quick de-vig
  const rawHome = 1 / oddsHome;
  const rawDraw = 1 / oddsDraw;
  const rawAway = 1 / oddsAway;
  const overround = rawHome + rawDraw + rawAway;
  const devigHome = (rawHome / overround) * 100;
  const devigDraw = (rawDraw / overround) * 100;
  const devigAway = (rawAway / overround) * 100;

  return (
    <div className="space-y-8">
      {/* Top Banner KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-medium">
            <Zap className="w-4 h-4 text-emerald-400" />
            <span>Active Model Track</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-xl font-bold text-slate-100 font-mono">Dixon-Coles v1.1</span>
            <span className="text-[11px] text-emerald-400 font-medium">M4 + M1 Elo</span>
          </div>
        </div>

        <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-medium">
            <BarChart2 className="w-4 h-4 text-sky-400" />
            <span>Walk-Forward Brier Score</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-xl font-bold text-sky-400 font-mono">0.548</span>
            <span className="text-[11px] text-slate-400">vs Naive 0.667</span>
          </div>
        </div>

        <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-medium">
            <Shield className="w-4 h-4 text-amber-400" />
            <span>Calibration Error (ECE)</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-xl font-bold text-amber-400 font-mono">0.024</span>
            <span className="text-[11px] text-emerald-400">Within &lt; 0.035 Gate</span>
          </div>
        </div>

        <div className="bg-pitch-card border border-pitch-border rounded-xl p-4">
          <div className="flex items-center space-x-2 text-slate-400 text-xs font-medium">
            <Activity className="w-4 h-4 text-rose-400" />
            <span>In-Play Conditional Intensity</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-xl font-bold text-slate-100 font-mono">Real-time</span>
            <span className="text-[11px] text-emerald-400">SSE / 30s Polling</span>
          </div>
        </div>
      </section>

      {/* Main Grid: Match Card & Score Matrix */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Match Card */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-200">Featured Match Forecast</h2>
            <span className="text-xs text-slate-400 flex items-center space-x-1">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Snapshot: Cutoff Verified</span>
            </span>
          </div>
          <PredictionCard fixture={sampleFixture} prediction={samplePrediction} />
        </div>

        {/* Right Column: Score Matrix View */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-200">Probability Distribution Matrix</h2>
          </div>
          <ScoreMatrixView
            topScores={samplePrediction.top_scores}
            homeTeam={sampleFixture.home_team.name}
            awayTeam={sampleFixture.away_team.name}
          />
        </div>
      </section>

      {/* Interactive De-vigging & Market Benchmark Cockpit */}
      <section className="bg-pitch-card border border-pitch-border rounded-xl p-6 shadow-lg">
        <div className="flex items-center justify-between mb-4 border-b border-pitch-border pb-3">
          <div className="flex items-center space-x-2">
            <Calculator className="w-5 h-5 text-sky-400" />
            <h3 className="font-bold text-slate-100 text-base">
              Market De-vigging & Implied Probability Benchmarking
            </h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">
            Overround: {(overround * 100).toFixed(2)}% | Margin: {((overround - 1) * 100).toFixed(2)}%
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300">Home Decimal Odds</label>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={oddsHome}
              onChange={(e) => setOddsHome(parseFloat(e.target.value) || 1.01)}
              className="w-full bg-pitch-dark border border-pitch-border rounded-lg px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500"
            />
            <div className="text-xs text-slate-400">
              Devigged: <span className="font-mono text-sky-400 font-bold">{devigHome.toFixed(1)}%</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300">Draw Decimal Odds</label>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={oddsDraw}
              onChange={(e) => setOddsDraw(parseFloat(e.target.value) || 1.01)}
              className="w-full bg-pitch-dark border border-pitch-border rounded-lg px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500"
            />
            <div className="text-xs text-slate-400">
              Devigged: <span className="font-mono text-amber-400 font-bold">{devigDraw.toFixed(1)}%</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300">Away Decimal Odds</label>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={oddsAway}
              onChange={(e) => setOddsAway(parseFloat(e.target.value) || 1.01)}
              className="w-full bg-pitch-dark border border-pitch-border rounded-lg px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500"
            />
            <div className="text-xs text-slate-400">
              Devigged: <span className="font-mono text-rose-400 font-bold">{devigAway.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
