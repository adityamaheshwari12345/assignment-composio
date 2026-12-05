export function PageSkeleton({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-5 py-14" aria-busy="true" aria-label={label}>
      <div className="h-9 w-80 max-w-full bg-muted" />
      <div className="mt-4 h-4 w-[28rem] max-w-full bg-muted" />
      <div className="mt-12 space-y-px border-t">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-14 border-b" />)}
      </div>
    </div>
  );
}
