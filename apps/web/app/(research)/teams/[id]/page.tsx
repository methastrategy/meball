import Link from "next/link";
import { ResearchStateBanner } from "@/components/research/ResearchStateBanner";
import { readTeamFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function TeamPage({ params }: { params: { id: string } }) {
  const { body } = readTeamFromRelease(params.id);

  if (!body.data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Team</h1>
        <ResearchStateBanner
          state="error"
          title={body.error?.code ?? "NOT_FOUND"}
          message={body.error?.message ?? "Team not found in active release."}
        />
        <Link
          href="/today"
          className="touch-target inline-flex rounded-md border border-pitch-border bg-pitch-card px-4 text-sm text-slate-200 hover:bg-pitch-elevated"
        >
          ← Back to Today
        </Link>
      </div>
    );
  }

  const { team, current_elo, record, fixtures } = body.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold text-emerald-400">
            {team.competition_code} · {team.team_id}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-100">
            {team.canonical_name}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Source: {team.source_id} · Provider ID: {team.provider_id}
          </p>
        </div>
        <div className="rounded-lg border border-pitch-border bg-pitch-card px-4 py-2.5 text-right">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Latest Elo</p>
          <p className="font-mono text-xl font-bold tabular-nums text-emerald-400">
            {current_elo !== null ? current_elo.toFixed(1) : "N/A"}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: "Played", val: record.played },
          { label: "Wins", val: record.wins },
          { label: "Draws", val: record.draws },
          { label: "Losses", val: record.losses },
          { label: "GF / GA", val: `${record.gf} / ${record.ga}` },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-pitch-border bg-pitch-card p-3">
            <p className="text-xs text-slate-400">{item.label}</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
              {item.val}
            </p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
        <h2 className="mb-3 text-sm font-semibold text-slate-100">
          Fixture History ({fixtures.length})
        </h2>
        <div className="divide-y divide-pitch-border">
          {fixtures.map((fx) => (
            <Link
              key={fx.fixture_id}
              href={`/matches/${fx.fixture_id}`}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:bg-pitch-elevated/40"
            >
              <div>
                <p className="font-medium text-slate-100">
                  {fx.home_team_name} vs {fx.away_team_name}
                </p>
                <p className="font-mono text-xs text-slate-400">
                  {fx.competition_code} · {fx.season} · {fx.kickoff_bangkok}
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                {fx.result ? (
                  <span className="rounded border border-pitch-border bg-pitch-dark px-2 py-1 text-slate-100">
                    {fx.result.home_goals} - {fx.result.away_goals}
                  </span>
                ) : null}
                <span
                  className={
                    fx.forecast?.disposition === "AVAILABLE" ? "text-emerald-400" : "text-amber-300"
                  }
                >
                  {fx.forecast?.disposition ?? "N/A"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
