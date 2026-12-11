export default function LoadingMatchDetails() {
  return (
    <main aria-busy="true" className="mx-auto max-w-4xl space-y-4 px-3 py-6">
      <div className="h-48 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      <div className="h-32 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
    </main>
  );
}
