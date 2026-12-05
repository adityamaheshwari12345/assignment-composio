import { cn } from "@/lib/utils";

export type Tone = "ink" | "muted" | "ok" | "warn" | "bad";
const TONE: Record<Tone, string> = {
  ink: "text-foreground",
  muted: "text-muted-foreground",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
};

/** A status mark: small mono caps in a tone colour, with a square bullet. Never a filled pill. */
export function Tag({ tone = "muted", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[0.06em]", TONE[tone], className)}>
      <span aria-hidden className="size-[5px] shrink-0 bg-current" />
      {children}
    </span>
  );
}
