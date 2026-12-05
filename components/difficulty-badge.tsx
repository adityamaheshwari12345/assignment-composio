import { DIFFICULTY_META } from "@/lib/format";
import { cn } from "@/lib/utils";

const STEPS = ["Easy", "Moderate", "Hard", "Very hard"];

/** Difficulty as a four-step meter plus label and score, in one tone of ink. */
export function DifficultyBadge({ label, score, className }: { label: string; score?: number | null; className?: string }) {
  const level = STEPS.indexOf(label) + 1;
  return (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap text-[13px]", DIFFICULTY_META[label] ?? DIFFICULTY_META.Incomplete, className)}>
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cn("w-[3px] bg-current", n <= level ? "opacity-100" : "opacity-20")} style={{ height: 4 + n * 2 }} />
        ))}
      </span>
      <span className="font-medium">{label}</span>
      {score !== null && score !== undefined && <span className="tnum font-mono text-[11px] opacity-70">{Math.round(score)}</span>}
    </span>
  );
}
