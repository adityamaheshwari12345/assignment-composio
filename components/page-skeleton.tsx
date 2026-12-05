export function PageSkeleton({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-10" aria-busy="true" aria-label={label}>
      <div className="h-8 w-72 rounded bg-muted" />
      <div className="mt-3 h-4 w-96 max-w-full rounded bg-muted" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-36 rounded-xl bg-muted" />)}
      </div>
      <div className="mt-8 h-64 rounded-xl bg-muted" />
    </div>
  );
}
