import { cn } from "@/lib/utils";

/** An inline notice: a left rule in the tone colour, no fill. */
export function Notice({ tone = "warn", className, children, role }: { tone?: "warn" | "bad" | "ink" | "accent"; className?: string; children: React.ReactNode; role?: string }) {
  const rule = { warn: "border-warn", bad: "border-bad", ink: "border-rule", accent: "border-accent" }[tone];
  return (
    <div role={role} className={cn("border-l-2 py-1 pl-4 text-sm leading-relaxed", rule, tone === "bad" && "text-bad", className)}>
      {children}
    </div>
  );
}
