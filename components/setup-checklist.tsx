"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { EvidenceLabel, SourceRefs } from "@/components/evidence-label";
import { formatRange, safeHref } from "@/lib/format";
import type { SetupStep } from "@/lib/schemas/guide";
import { cn } from "@/lib/utils";

const AGENT_STATUS: Record<SetupStep["agentActionStatus"], string> = {
  completed: "Agent completed (research only)",
  attempted_blocked: "Agent attempted — blocked by sign-in",
  not_attempted: "Not attempted by agent",
  not_possible: "Agent cannot do this",
};
const OWNER: Record<SetupStep["responsibleParty"], string> = { agent: "Agent", human: "You", both: "You + agent" };

export function SetupChecklist({ steps, storageKey }: { steps: SetupStep[]; storageKey: string }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
      setDone(JSON.parse(localStorage.getItem(storageKey) ?? "{}"));
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => {
    if (loaded) localStorage.setItem(storageKey, JSON.stringify(done));
  }, [done, loaded, storageKey]);

  const count = steps.filter((s) => done[s.id]).length;
  const testSteps = steps.filter((s) => s.phase === "test");
  const testDone = testSteps.every((s) => done[s.id]);
  const pct = steps.length ? Math.round((count / steps.length) * 100) : 0;

  return (
    <div>
      <div className="no-print mb-4 rounded-lg border bg-muted/40 p-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">
            {count} of {steps.length} steps complete
          </span>
          <span className="text-xs text-muted-foreground">
            {testDone ? "✓ Test-ready steps done" : `${testSteps.filter((s) => done[s.id]).length}/${testSteps.length} test-ready steps`} · saved in this browser
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ol className="space-y-3">
        {steps.map((s, i) => {
          const href = safeHref(s.officialUrl);
          const checked = Boolean(done[s.id]);
          return (
            <li key={s.id} className={cn("print-break rounded-xl border bg-card p-4", checked && "bg-muted/40")}>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setDone((d) => ({ ...d, [s.id]: e.target.checked }))}
                  className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                  aria-label={`Mark step ${i + 1} complete`}
                />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className={cn("font-medium", checked && "text-muted-foreground line-through")}>{s.title}</h3>
                    <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", s.phase === "test" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900")}>
                      {s.phase === "test" ? "Needed to test" : "Production only"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>Owner: <span className="text-foreground">{OWNER[s.responsibleParty]}</span></span>
                    <span>Effort: <span className="text-foreground">{formatRange(s.estimatedEffort)}</span></span>
                    <span>{AGENT_STATUS[s.agentActionStatus]}</span>
                    <EvidenceLabel status={s.evidenceStatus} />
                    <SourceRefs ids={s.sourceIds} />
                  </div>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                    {s.instructions.map((x, j) => <li key={j}>{x}</li>)}
                  </ul>
                  {s.prerequisites.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Requires: {s.prerequisites.join("; ")}</p>}
                  <p className="mt-2 text-sm"><span className="font-medium">Expected result:</span> {s.expectedResult}</p>
                  {s.agentActionNote && <p className="mt-1 text-xs text-muted-foreground">Agent note: {s.agentActionNote}</p>}
                  {href && (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-primary hover:underline">
                      Open official page <ExternalLink className="size-3" />
                    </a>
                  )}
                  {s.blockers.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {s.blockers.map((b, j) => (
                        <div key={j} className="flex gap-2 rounded-md border border-red-100 bg-red-50/60 p-2 text-xs">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-700" />
                          <span><span className="font-medium text-red-900">{b.title}.</span> {b.resolution}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
