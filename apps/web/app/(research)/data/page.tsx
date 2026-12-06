import { ResearchStateBanner } from "@/components/research/ResearchStateBanner";
import { readDataSourcesFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function DataPage() {
  const { body } = readDataSourcesFromRelease();
  const srcData = body.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Data</h1>
          <p className="mt-1 text-sm text-slate-400">
            Admitted research sources, cryptographic hashes, 2025/26 policy lock, and quarantine log.
          </p>
        </div>
        <span className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-1 font-mono text-xs font-semibold text-rose-300">
          {srcData?.season_policy_lock ?? "DATA_BLOCKED:SEASON_2025_26_FORBIDDEN"}
        </span>
      </header>

      {body.error || !srcData ? (
        <ResearchStateBanner
          state="error"
          title={body.error?.code ?? "UNAVAILABLE"}
          message={body.error?.message ?? "Data sources unavailable."}
        />
      ) : (
        <>
          <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">Admitted Sources</h2>
              <span className="font-mono text-xs text-slate-400">
                Active Release: {srcData.release_id} · Competitions: {srcData.allowed_competitions.join(", ")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
                    <th className="px-3 py-2">Source ID</th>
                    <th className="px-3 py-2">License</th>
                    <th className="px-3 py-2">Seasons</th>
                    <th className="px-3 py-2">Admitted</th>
                    <th className="px-3 py-2">Quarantined</th>
                    <th className="px-3 py-2">Source SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pitch-border">
                  {srcData.sources.map((s) => (
                    <tr key={s.source_id}>
                      <td className="px-3 py-2 font-mono font-semibold text-emerald-400">{s.source_id}</td>
                      <td className="px-3 py-2 text-slate-200">{s.license_name}</td>
                      <td className="px-3 py-2 font-mono text-slate-300">{s.seasons.join(", ")}</td>
                      <td className="px-3 py-2 font-mono text-slate-100">{s.record_count}</td>
                      <td className="px-3 py-2 font-mono text-amber-300">{s.quarantined_count}</td>
                      <td className="px-3 py-2 font-mono text-slate-400">{s.source_hash.slice(0, 16)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-100">
              Quarantine & Policy Block Log ({srcData.quarantine_count})
            </h2>
            <div className="space-y-2 text-xs">
              {srcData.quarantine_records.map((q) => (
                <div key={q.quarantine_id} className="rounded border border-pitch-border bg-pitch-dark p-3">
                  <div className="flex flex-wrap justify-between gap-2 font-mono">
                    <span className="font-semibold text-amber-300">{q.reason_code}</span>
                    <span className="text-slate-400">
                      {q.entity_kind} · {q.raw_identifier}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{q.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
