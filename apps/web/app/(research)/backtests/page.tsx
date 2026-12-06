import { ProvenanceBadges, ResearchStateBanner } from "@/components/research/ResearchStateBanner";
import { readExperimentsFromRelease } from "@/lib/research/reader";

export const dynamic = "force-dynamic";

export default function BacktestsPage() {
  const { body } = readExperimentsFromRelease();
  const experiments = body.data?.experiments ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">Backtests</h1>
          <p className="mt-1 text-sm text-slate-400">
            Leak-free Same-Day Group Split walk-forward evaluation on paired resolved fixtures.
          </p>
        </div>
        {experiments[0] ? <ProvenanceBadges issuanceMode={experiments[0].issuance_mode} /> : null}
      </header>

      {body.error ? (
        <ResearchStateBanner state="error" title={body.error.code} message={body.error.message} />
      ) : experiments.length === 0 ? (
        <ResearchStateBanner
          state="empty"
          title="No Backtest Experiments"
          message="Run `python -m football_engine backtest` and `publish` to inspect experiment runs."
        />
      ) : (
        experiments.map((exp) => (
          <section key={exp.experiment_id} className="space-y-4 rounded-lg border border-pitch-border bg-pitch-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pitch-border pb-3">
              <div>
                <h2 className="font-mono text-base font-bold text-emerald-400">{exp.experiment_id}</h2>
                <p className="font-mono text-xs text-slate-400">
                  Policy: {exp.split_policy} · Dataset: {exp.dataset_version}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400">
                Hash: {exp.input_manifest_hash.slice(0, 12)}…
              </span>
            </div>

            {/* Denominator Breakdown */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: "Requested", val: exp.denominator.requested },
                { label: "Eligible", val: exp.denominator.eligible },
                { label: "Forecasted", val: exp.denominator.forecasted },
                { label: "Abstained", val: exp.denominator.abstained },
                { label: "Paired Resolved", val: exp.denominator.resolved },
              ].map((d) => (
                <div key={d.label} className="rounded border border-pitch-border bg-pitch-dark p-3">
                  <p className="text-xs text-slate-400">{d.label}</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-100">{d.val}</p>
                </div>
              ))}
            </div>

            {/* Exclusions */}
            {Object.keys(exp.denominator.exclusions).length > 0 ? (
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(exp.denominator.exclusions).map(([reason, count]) => (
                  <span
                    key={reason}
                    className="rounded border border-amber-500/30 bg-amber-950/30 px-2.5 py-1 font-mono text-amber-200"
                  >
                    {reason}: {count}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Paired Model Comparison Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
                    <th className="px-3 py-2 font-semibold">Model</th>
                    <th className="px-3 py-2 font-semibold">Market</th>
                    <th className="px-3 py-2 font-semibold">N</th>
                    <th className="px-3 py-2 font-semibold">Log Loss (95% CI)</th>
                    <th className="px-3 py-2 font-semibold">Brier (95% CI)</th>
                    <th className="px-3 py-2 font-semibold">RPS (95% CI)</th>
                    <th className="px-3 py-2 font-semibold">ECE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pitch-border">
                  {exp.models.flatMap((model) =>
                    model.markets.map((mkt, idx) => (
                      <tr key={`${model.model_id}-${mkt.market}`} className="hover:bg-pitch-elevated/40">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-100">
                          {idx === 0 ? model.model_label : ""}
                        </td>
                        <td className="px-3 py-2 font-mono text-emerald-400">{mkt.market}</td>
                        <td className="px-3 py-2 font-mono text-slate-300">{mkt.n_resolved}</td>
                        <td className="px-3 py-2 font-mono text-slate-100">
                          {mkt.log_loss.value.toFixed(4)}{" "}
                          <span className="text-slate-400">
                            [{mkt.log_loss.ci_lower.toFixed(4)}, {mkt.log_loss.ci_upper.toFixed(4)}]
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-100">
                          {mkt.brier_score.value.toFixed(4)}{" "}
                          <span className="text-slate-400">
                            [{mkt.brier_score.ci_lower.toFixed(4)}, {mkt.brier_score.ci_upper.toFixed(4)}]
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-100">
                          {mkt.rps
                            ? `${mkt.rps.value.toFixed(4)} [${mkt.rps.ci_lower.toFixed(4)}, ${mkt.rps.ci_upper.toFixed(4)}]`
                            : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-200">{mkt.ece.toFixed(4)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Out-of-Fold Calibration Info */}
            {exp.calibration_info ? (
              <div className="rounded border border-pitch-border bg-pitch-dark px-3 py-2 font-mono text-xs text-slate-300">
                Out-of-Fold Calibration ({exp.calibration_info.artifact_hash}): T ={" "}
                <span className="text-emerald-400">{exp.calibration_info.temperature_1x2.toFixed(4)}</span> · n ={" "}
                {exp.calibration_info.n_samples} · ECE {exp.calibration_info.ece_before.toFixed(4)} →{" "}
                <span className="text-emerald-400">{exp.calibration_info.ece_after.toFixed(4)}</span>
              </div>
            ) : null}

            {/* Selective High-Confidence Accuracy Matrix (70% / 75% / 80%+) */}
            {exp.confidence_tiers && Object.keys(exp.confidence_tiers).length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Selective High-Confidence Accuracy Tiers (Out-of-Sample)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-pitch-border bg-pitch-elevated text-slate-300">
                        <th className="px-3 py-2 font-semibold">Model</th>
                        <th className="px-3 py-2 font-semibold">Market</th>
                        <th className="px-3 py-2 font-semibold">Gate P ≥</th>
                        <th className="px-3 py-2 font-semibold">Selected (Cov%)</th>
                        <th className="px-3 py-2 font-semibold">Hit Rate (95% Wilson CI)</th>
                        <th className="px-3 py-2 font-semibold">Avg Fair Odds</th>
                        <th className="px-3 py-2 font-semibold">Realized ROI</th>
                        <th className="px-3 py-2 font-semibold">ECE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-pitch-border">
                      {Object.entries(exp.confidence_tiers).flatMap(([modelId, tiers]) =>
                        tiers
                          .filter((t) => t.threshold >= 0.7 && t.n_selected > 0)
                          .map((t) => (
                            <tr
                              key={`${modelId}-${t.market}-${t.threshold}`}
                              className="hover:bg-pitch-elevated/40"
                            >
                              <td className="px-3 py-2 font-mono font-semibold text-slate-100">{modelId}</td>
                              <td className="px-3 py-2 font-mono text-emerald-400">{t.market}</td>
                              <td className="px-3 py-2 font-mono text-slate-200">
                                {(t.threshold * 100).toFixed(0)}%
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300">
                                {t.n_selected} ({t.coverage_pct.toFixed(1)}%)
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold text-emerald-300">
                                {t.hit_rate_pct.toFixed(2)}%{" "}
                                <span className="font-normal text-slate-400">
                                  [{t.ci_lower.toFixed(1)}%, {t.ci_upper.toFixed(1)}%]
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300">
                                {t.avg_fair_odds ? t.avg_fair_odds.toFixed(3) : "—"}
                              </td>
                              <td
                                className={`px-3 py-2 font-mono ${
                                  t.realized_roi_pct !== null && t.realized_roi_pct >= 0
                                    ? "text-emerald-400"
                                    : "text-slate-300"
                                }`}
                              >
                                {t.realized_roi_pct !== null
                                  ? `${t.realized_roi_pct >= 0 ? "+" : ""}${t.realized_roi_pct.toFixed(2)}%`
                                  : "—"}
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300">
                                {t.ece !== null ? t.ece.toFixed(4) : "—"}
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </section>
        ))
      )}
    </div>
  );
}
