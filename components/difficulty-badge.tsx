import { DIFFICULTY_META } from "@/lib/format";
import { cn } from "@/lib/utils";

export function DifficultyBadge({ label, score, className }: { label: string; score?: number | null; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", DIFFICULTY_META[label] ?? DIFFICULTY_META.Incomplete, className)}>
      {label}
      {score !== null && score !== undefined && <span className="font-normal opacity-75">{Math.round(score)}/100</span>}
    </span>
  );
}
