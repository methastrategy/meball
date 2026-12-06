import React from "react";

interface ScoreMatrixGridProps {
  matrix: number[][];
  homeName: string;
  awayName: string;
}

export function ScoreMatrixGrid({ matrix, homeName, awayName }: ScoreMatrixGridProps) {
  const maxVal = Math.max(
    0.001,
    ...matrix.flatMap((row) => row)
  );

  return (
    <div className="overflow-x-auto">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>
          Rows: <strong className="text-slate-200">{homeName}</strong> (0–{matrix.length - 1})
        </span>
        <span>
          Cols: <strong className="text-slate-200">{awayName}</strong> (0–{matrix.length - 1})
        </span>
      </div>
      <table className="w-full border-collapse text-center text-xs tabular-nums">
        <thead>
          <tr>
            <th className="border border-pitch-border bg-pitch-elevated px-2 py-1.5 text-slate-400">
              H \ A
            </th>
            {matrix[0]?.map((_, y) => (
              <th
                key={y}
                className="border border-pitch-border bg-pitch-elevated px-2 py-1.5 font-mono text-slate-300"
              >
                {y}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, x) => (
            <tr key={x}>
              <th className="border border-pitch-border bg-pitch-elevated px-2 py-1.5 font-mono text-slate-300">
                {x}
              </th>
              {row.map((prob, y) => {
                const intensity = Math.min(1, prob / maxVal);
                const bgOpacity = Math.round(intensity * 65);
                return (
                  <td
                    key={y}
                    title={`${homeName} ${x} - ${y} ${awayName}: ${(prob * 100).toFixed(2)}%`}
                    style={{
                      backgroundColor: `rgba(16, 185, 129, ${(bgOpacity / 100).toFixed(2)})`,
                    }}
                    className="border border-pitch-border px-1.5 py-1.5 font-mono text-[11px] text-slate-100"
                  >
                    {(prob * 100).toFixed(1)}%
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
