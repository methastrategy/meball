import Link from "next/link";
import { ProvenanceBadges, ResearchStateBanner } from "@/components/research/ResearchStateBanner";
import { readPerformanceFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function PerformancePage() {
  const { body } = readPerformanceFromRelease();
  const perf = body.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Performance</h1>
          <p className="mt-1 text-sm text-slate-400">
            Resolved forecast ledger, empirical calibration bins, and abstention audit.
          </p>
        </div>
        {perf ? (
          <ProvenanceBadges
            issuanceMode={perf.issuance_mode}
            calibrationStatus={perf.calibration_status}
          />
        ) : null}
      </header>

      {body.error || !perf ? (
        <ResearchStateBanner
          state="error"
          title={body.error?.code ?? "UNAVAILABLE"}
          message={body.error?.message ?? "Performance summary unavailable."}
        />
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-2">
            {/* Calibration Bins */}
            <div className="rounded-lg border border-pitch-border bg-pitch-card p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-100">
                Home Win Calibration Bins
              </h2>
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
                    <th className="px-3 py-2">Bin</th>
                    <th className="px-3 py-2">Count</th>
                    <th className="px-3 py-2">Avg Conf</th>
                    <th className="px-3 py-2">Empirical Acc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pitch-border">
                  {perf.calibration_bins_home_win.map((b) => (
                    <tr key={b.bin}>
                      <td className="px-3 py-1.5 font-mono text-slate-200">{b.bin}</td>
                      <td className="px-3 py-1.5 font-mono text-slate-300">{b.count}</td>
                      <td className="px-3 py-1.5 font-mono text-slate-200">
                        {b.avg_confidence !== null ? `${(b.avg_confidence * 100).toFixed(1)}%` : "—"}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-emerald-400">
                        {b.empirical_accuracy !== null ? `${(b.empirical_accuracy * 100).toFixed(1)}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Abstention Audit */}
            <div className="rounded-lg border border-pitch-border bg-pitch-card p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-100">
                Abstention Audit ({perf.abstention_audit.total_abstained} total)
              </h2>
              <div className="mb-3 flex flex-wrap gap-2">
                {Object.entries(perf.abstention_audit.reason_counts).map(([code, count]) => (
                  <span
                    key={code}
                    className="rounded border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 font-mono text-xs text-amber-200"
                  >
                    {code}: {count}
                  </span>
                ))}
              </div>
              <ul className="space-y-2 text-xs">
                {perf.abstention_audit.examples.slice(0, 6).map((ex) => (
                  <li key={ex.fixture_id} className="rounded border border-pitch-border bg-pitch-dark p-2.5">
                    <Link href={`/matches/${ex.fixture_id}`} className="font-medium text-slate-100 hover:text-emerald-400">
                      {ex.match}
                    </Link>
                    <p className="mt-0.5 font-mono text-slate-400">
                      {ex.competition_code} · Hist H:{ex.home_history_count} A:{ex.away_history_count} ·{" "}
                      {ex.reason_codes.join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Resolved Ledger */}
          <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-100">
              Resolved Forecast Ledger (Sample {perf.resolved_ledger.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
                    <th className="px-3 py-2">Match</th>
                    <th className="px-3 py-2">Comp</th>
                    <th className="px-3 py-2">Score</th>
                    <th className="px-3 py-2">P(1)</th>
                    <th className="px-3 py-2">P(X)</th>
                    <th className="px-3 py-2">P(2)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pitch-border">
                  {perf.resolved_ledger.map((row) => (
                    <tr key={row.fixture_id} className="hover:bg-pitch-elevated/40">
                      <td className="px-3 py-2">
                        <Link href={`/matches/${row.fixture_id}`} className="text-slate-100 hover:text-emerald-400">
                          {row.match}
                        </Link>
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-400">{row.competition_code}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-100">{row.score}</td>
                      <td className="px-3 py-2 font-mono text-emerald-400">{(row.prob_home * 100).toFixed(1)}%</td>
                      <td className="px-3 py-2 font-mono text-amber-300">{(row.prob_draw * 100).toFixed(1)}%</td>
                      <td className="px-3 py-2 font-mono text-rose-400">{(row.prob_away * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
