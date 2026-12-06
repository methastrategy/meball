import React from "react";
import type { AHISettlementRow } from "@/lib/research/contracts";

interface AHITableProps {
  rows: AHISettlementRow[];
  fairLine?: number | null;
}

export function AHITable({ rows, fairLine }: AHITableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs tabular-nums">
        <thead>
          <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
            <th className="px-3 py-2 font-semibold">Home Line</th>
            <th className="px-3 py-2 font-semibold">Origin</th>
            <th className="px-3 py-2 font-semibold text-emerald-400">FW</th>
            <th className="px-3 py-2 font-semibold text-emerald-300">HW</th>
            <th className="px-3 py-2 font-semibold text-amber-300">Push</th>
            <th className="px-3 py-2 font-semibold text-rose-300">HL</th>
            <th className="px-3 py-2 font-semibold text-rose-400">FL</th>
            <th className="px-3 py-2 font-semibold text-slate-200">Fair Odds</th>
            <th className="px-3 py-2 font-semibold text-slate-200">E[Return]</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-pitch-border">
          {rows.map((r) => {
            const isFair = fairLine !== undefined && fairLine !== null && Math.abs(r.line - fairLine) < 1e-6;
            return (
              <tr
                key={r.line}
                className={isFair ? "bg-emerald-950/30 hover:bg-emerald-950/40" : "hover:bg-pitch-elevated/50"}
              >
                <td className="px-3 py-2 font-mono font-semibold text-slate-100">
                  {r.line > 0 ? `+${r.line.toFixed(2)}` : r.line.toFixed(2)}
                  {isFair ? (
                    <span className="ml-1.5 rounded border border-emerald-500/40 bg-emerald-950/60 px-1 py-0.5 text-[10px] text-emerald-300">
                      FAIR
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  <span className="rounded border border-pitch-border bg-pitch-dark px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {r.line_origin}
                  </span>
                </td>
                <td className="px-3 py-2 text-emerald-400">{(r.p_full_win * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 text-emerald-300">{(r.p_half_win * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 text-amber-300">{(r.p_push * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 text-rose-300">{(r.p_half_loss * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 text-rose-400">{(r.p_full_loss * 100).toFixed(1)}%</td>
                <td className="px-3 py-2 font-mono text-slate-200">
                  {r.fair_decimal_odds ? r.fair_decimal_odds.toFixed(3) : "—"}
                </td>
                <td
                  className={`px-3 py-2 font-mono font-semibold ${
                    r.expected_return >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {r.expected_return >= 0 ? "+" : ""}
                  {r.expected_return.toFixed(4)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
