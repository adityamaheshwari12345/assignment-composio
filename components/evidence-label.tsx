import { Tag, type Tone } from "@/components/tag";
import { EVIDENCE_META } from "@/lib/format";
import type { EvidenceStatus } from "@/lib/schemas/guide";

const TONE: Record<EvidenceStatus, Tone> = { tested: "ok", documented: "ink", secondary: "muted", estimated: "warn", unverified: "muted", blocked: "bad" };

export function EvidenceLabel({ status, className }: { status: EvidenceStatus; className?: string }) {
  const m = EVIDENCE_META[status];
  return (
    <Tag tone={TONE[status]} title={m.description} className={className}>
      {m.label}
    </Tag>
  );
}

export function SourceRefs({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1 align-baseline">
      {ids.map((id) => (
        <a key={id} href={`#source-${id}`} className="font-mono text-[10.5px] text-muted-foreground hover:text-accent">
          [{id}]
        </a>
      ))}
    </span>
  );
}
