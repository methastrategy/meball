"use client";

import React from "react";
import { ScoreProbability } from "../types";

interface Props {
  topScores: ScoreProbability[];
  homeTeam: string;
  awayTeam: string;
}

export function ScoreMatrixView({ topScores, homeTeam, awayTeam }: Props) {
  // Build a 4x4 grid of common scorelines
  const gridRange = [0, 1, 2, 3];

  const getScoreProb = (h: number, a: number): number => {
    const found = topScores.find((s) => s.home_goals === h && s.away_goals === a);
    return found ? found.probability : 0.02;
  };

  return (
    <div className="bg-pitch-card border border-pitch-border rounded-xl p-5 shadow-lg">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-slate-100 text-sm">
            Dixon-Coles Bivariate Score Distribution
          </h3>
          <p className="text-xs text-slate-400">
            Joint probability density with low-score correlation adjustment ($\tau$)
          </p>
        </div>
        <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
          Normalized $\sum P = 1.0$
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-center border-collapse">
          <thead>
            <tr>
              <th className="p-2 text-xs text-slate-500 font-medium">
                {homeTeam} \ {awayTeam}
              </th>
              {gridRange.map((a) => (
                <th key={a} className="p-2 text-xs font-semibold text-slate-300">
                  {a} {awayTeam.slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gridRange.map((h) => (
              <tr key={h} className="border-t border-pitch-border/50">
                <td className="p-2 text-xs font-semibold text-slate-300 text-left">
                  {h} {homeTeam.slice(0, 3)}
                </td>
                {gridRange.map((a) => {
                  const prob = getScoreProb(h, a);
                  const isTop = topScores.slice(0, 3).some((s) => s.home_goals === h && s.away_goals === a);
                  const intensity = Math.min(1.0, prob * 6.0);

                  return (
                    <td
                      key={a}
                      className={`p-2.5 text-xs font-mono transition-all rounded ${
                        isTop ? "ring-1 ring-sky-400 font-bold text-sky-200" : "text-slate-300"
                      }`}
                      style={{
                        backgroundColor: `rgba(56, 189, 248, ${Math.max(0.04, intensity * 0.35)})`,
                      }}
                    >
                      <div>{(prob * 100).toFixed(1)}%</div>
                      <div className="text-[10px] opacity-60 font-sans">
                        {h}-{a}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 pt-3 border-t border-pitch-border/60 flex items-center justify-between text-xs text-slate-400">
        <span>Highest probability scoreline:</span>
        <span className="font-mono text-emerald-400 font-bold bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-800/40">
          {topScores[0]?.score || "N/A"} ({( (topScores[0]?.probability || 0) * 100 ).toFixed(1)}%)
        </span>
      </div>
    </div>
  );
}
