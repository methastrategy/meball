import Link from "next/link";
import { AHITable } from "@/components/research/AHITable";
import { ProbabilityBar } from "@/components/research/ProbabilityBar";
import { ProvenanceBadges, ResearchStateBanner } from "@/components/research/ResearchStateBanner";
import { ScoreMatrixGrid } from "@/components/research/ScoreMatrixGrid";
import { readFixtureFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function MatchPage({ params }: { params: { id: string } }) {
  const { body } = readFixtureFromRelease(params.id);

  if (!body.data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">Match</h1>
        <ResearchStateBanner
          state="error"
          title={body.error?.code ?? "NOT_FOUND"}
          message={body.error?.message ?? "Fixture not found in active release."}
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

  const { fixture, latest_schedule, kickoff_bangkok, latest_result, fixture_revisions, result_revisions, forecast } =
    body.data;
  const dist = forecast?.probabilities ?? null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-mono font-semibold text-emerald-400">
              {fixture.competition_code} · {fixture.season} · MD {fixture.matchday}
            </span>
            <span>·</span>
            <span className="tabular-nums">{kickoff_bangkok} (ICT)</span>
            {latest_schedule.is_neutral_venue ? (
              <span className="rounded border border-amber-500/40 bg-amber-950/40 px-1.5 py-0.5 text-[11px] text-amber-300">
                Neutral Venue
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-100">
            <Link href={`/teams/${fixture.home_team_id}`} className="hover:text-emerald-400">
              {fixture.home_team_name}
            </Link>{" "}
            <span className="text-slate-500">vs</span>{" "}
            <Link href={`/teams/${fixture.away_team_id}`} className="hover:text-emerald-400">
              {fixture.away_team_name}
            </Link>
          </h1>
          <p className="mt-1 font-mono text-xs text-slate-400">
            ID: {fixture.fixture_id} · Cutoff: {forecast?.data_cutoff_at ?? "N/A"}
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <ProvenanceBadges
            issuanceMode={forecast?.issuance_mode}
            calibrationStatus={forecast?.calibration_status}
          />
          {latest_result ? (
            <div className="rounded-lg border border-pitch-border bg-pitch-card px-4 py-2 font-mono text-lg font-bold tabular-nums text-slate-100">
              Final: {latest_result.home_goals} - {latest_result.away_goals}
            </div>
          ) : null}
        </div>
      </header>

      {!forecast || forecast.disposition !== "AVAILABLE" || !dist ? (
        <ResearchStateBanner
          state="abstain"
          title={`Forecast Disposition: ${forecast?.disposition ?? "ABSTAIN"}`}
          message={`Insufficient historical coverage before cutoff (Home: ${forecast?.home_history_count ?? 0}, Away: ${forecast?.away_history_count ?? 0} matches).`}
          reasonCodes={forecast?.reason_codes ?? ["INSUFFICIENT_COVERAGE"]}
        />
      ) : (
        <>
          {/* 1X2 + Derived Markets */}
          <section className="grid gap-4 md:grid-cols-4">
            <div className="rounded-lg border border-pitch-border bg-pitch-card p-4 md:col-span-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                1X2 Distribution ({forecast.model_id})
              </h2>
              <div className="mt-3">
                <ProbabilityBar
                  probHome={dist.prob_home}
                  probDraw={dist.prob_draw}
                  probAway={dist.prob_away}
                  homeLabel={fixture.home_team_name}
                  awayLabel={fixture.away_team_name}
                />
              </div>
              <p className="mt-3 font-mono text-xs tabular-nums text-slate-400">
                λH = {forecast.lambda_home?.toFixed(3)} · λA = {forecast.lambda_away?.toFixed(3)} ·
                E[GD] = {dist.expected_goal_diff >= 0 ? "+" : ""}
                {dist.expected_goal_diff.toFixed(3)}
              </p>
            </div>

            <div className="rounded-lg border border-pitch-border bg-pitch-card p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Totals &amp; Double Chance
              </h2>
              <p className="mt-2 font-mono text-lg font-bold tabular-nums text-emerald-400">
                O2.5 {(dist.prob_over_2_5 * 100).toFixed(1)}% · U2.5 {(dist.prob_under_2_5 * 100).toFixed(1)}%
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-300">
                O1.5 {((dist.prob_over_1_5 ?? 0) * 100).toFixed(1)}% · O3.5{" "}
                {((dist.prob_over_3_5 ?? 0) * 100).toFixed(1)}%
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                1X {((dist.prob_dc_1x ?? dist.prob_home + dist.prob_draw) * 100).toFixed(1)}% · X2{" "}
                {((dist.prob_dc_x2 ?? dist.prob_away + dist.prob_draw) * 100).toFixed(1)}%
              </p>
            </div>

            <div className="rounded-lg border border-pitch-border bg-pitch-card p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                BTTS &amp; Confidence Tier
              </h2>
              <p className="mt-2 font-mono text-lg font-bold tabular-nums text-emerald-400">
                BTTS Yes {(dist.prob_btts_yes * 100).toFixed(1)}%
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-300">
                Tier: {forecast.confidence_tier ?? "BELOW_THRESHOLD"}
              </p>
              {forecast.recommended_pick ? (
                <p className="mt-1 font-mono text-xs tabular-nums text-amber-300">
                  Top Pick: {forecast.recommended_pick}
                </p>
              ) : null}
            </div>
          </section>

          {/* 9x9 Joint Score Matrix */}
          <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Joint Score Distribution (0–{dist.max_goals})
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                Tail mass truncated: {(dist.tail_mass_truncated * 100).toFixed(4)}%
              </span>
            </div>
            <ScoreMatrixGrid
              matrix={dist.matrix}
              homeName={fixture.home_team_name}
              awayName={fixture.away_team_name}
            />
          </section>

          {/* AHI Table */}
          <section className="rounded-lg border border-pitch-border bg-pitch-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-100">
              Asian Handicap Index (AHI · Regulation Score)
            </h2>
            <AHITable rows={dist.ahi_table} fairLine={dist.fair_ahi_line} />
          </section>
        </>
      )}

      {/* Point-in-Time Revision Audit */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-pitch-border bg-pitch-card p-4">
          <h2 className="text-sm font-semibold text-slate-100">Schedule Revisions ({fixture_revisions.length})</h2>
          <ul className="mt-3 space-y-2 text-xs">
            {fixture_revisions.map((rev) => (
              <li key={rev.revision_id} className="rounded border border-pitch-border bg-pitch-dark p-2.5">
                <div className="flex justify-between font-mono text-slate-300">
                  <span>seq #{rev.revision_seq} · {rev.status}</span>
                  <span>obs: {rev.observed_at}</span>
                </div>
                <p className="mt-1 text-slate-400">
                  Kickoff: {rev.kickoff_utc} {rev.reason ? `· ${rev.reason}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-pitch-border bg-pitch-card p-4">
          <h2 className="text-sm font-semibold text-slate-100">Result Revisions ({result_revisions.length})</h2>
          <ul className="mt-3 space-y-2 text-xs">
            {result_revisions.map((rev) => (
              <li key={rev.revision_id} className="rounded border border-pitch-border bg-pitch-dark p-2.5">
                <div className="flex justify-between font-mono text-slate-300">
                  <span>seq #{rev.revision_seq} · {rev.home_goals}-{rev.away_goals}</span>
                  <span>obs: {rev.observed_at}</span>
                </div>
                {rev.reason ? <p className="mt-1 text-slate-400">{rev.reason}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
