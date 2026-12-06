import type { ResearchPage } from "@/types";

export function ResearchPlaceholder({ title, description }: ResearchPage) {
  return (
    <section aria-labelledby="research-page-title">
      <h1 id="research-page-title" className="text-3xl font-semibold text-slate-100">{title}</h1>
      <p className="mt-2 text-slate-300">{description}</p>
      <div role="status" className="mt-6 rounded-xl border border-pitch-border bg-pitch-card p-5">
        <p className="font-semibold text-slate-100">Awaiting data</p>
        <p className="mt-1 text-sm text-slate-300">No research release has been published yet.</p>
      </div>
    </section>
  );
}
