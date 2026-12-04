import { EVIDENCE_META } from "@/lib/format";
import type { EvidenceStatus } from "@/lib/schemas/guide";
import { cn } from "@/lib/utils";

export function EvidenceLabel({ status, className }: { status: EvidenceStatus; className?: string }) {
  const m = EVIDENCE_META[status];
  return (
    <span
      title={m.description}
      className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap", m.className, className)}
    >
      {m.label}
    </span>
  );
}

export function SourceRefs({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {ids.map((id) => (
        <a key={id} href={`#source-${id}`} className="rounded bg-muted px-1 font-mono text-[10px] text-muted-foreground hover:bg-primary/10 hover:text-primary">
          {id}
        </a>
      ))}
    </span>
  );
}
