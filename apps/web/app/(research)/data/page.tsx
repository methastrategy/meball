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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-primary)]">Data</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Admitted research sources, cryptographic hashes, 2025/26 policy lock, and quarantine log.
          </p>
        </div>
        <span className="font-mono-num rounded-md border border-[var(--accent-live-border)] bg-[var(--accent-live-bg)] px-3 py-1 text-xs font-semibold text-[var(--accent-live)]">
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
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">Admitted Sources</h2>
              <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                Active Release: {srcData.release_id} · Competitions: {srcData.allowed_competitions.join(", ")}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]">
                    <th className="px-3 py-2">Source ID</th>
                    <th className="px-3 py-2">License</th>
                    <th className="px-3 py-2">Seasons</th>
                    <th className="px-3 py-2">Admitted</th>
                    <th className="px-3 py-2">Quarantined</th>
                    <th className="px-3 py-2">Source SHA-256</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {srcData.sources.map((s) => (
                    <tr key={s.source_id}>
                      <td className="font-mono-num px-3 py-2 font-semibold text-[var(--accent-pick)]">{s.source_id}</td>
                      <td className="px-3 py-2 text-[var(--ink-secondary)]">{s.license_name}</td>
                      <td className="font-mono-num px-3 py-2 text-[var(--ink-secondary)]">{s.seasons.join(", ")}</td>
                      <td className="font-mono-num px-3 py-2 text-[var(--ink-primary)]">{s.record_count}</td>
                      <td className="font-mono-num px-3 py-2 text-[var(--accent-hdp)]">{s.quarantined_count}</td>
                      <td className="font-mono-num px-3 py-2 text-[var(--ink-muted)]">{s.source_hash.slice(0, 16)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h2 className="mb-3 text-sm font-semibold text-[var(--ink-primary)]">
              Quarantine & Policy Block Log ({srcData.quarantine_count})
            </h2>
            <div className="space-y-2 text-xs">
              {srcData.quarantine_records.map((q) => (
                <div key={q.quarantine_id} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <div className="font-mono-num flex flex-wrap justify-between gap-2">
                    <span className="font-semibold text-[var(--accent-hdp)]">{q.reason_code}</span>
                    <span className="text-[var(--ink-muted)]">
                      {q.entity_kind} · {q.raw_identifier}
                    </span>
                  </div>
                  <p className="mt-1 text-[var(--ink-secondary)]">{q.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
