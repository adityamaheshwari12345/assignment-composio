"use client";

import { useEffect, useState } from "react";
import { EvidenceLabel, SourceRefs } from "@/components/evidence-label";
import { Tag } from "@/components/tag";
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
      <div className="no-print mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">
            {count} of {steps.length} steps complete
          </span>
          <span className="text-xs text-muted-foreground">
            {testDone ? "Test-ready steps done" : `${testSteps.filter((s) => done[s.id]).length} of ${testSteps.length} test-ready steps`} · saved in this browser
          </span>
        </div>
        <div className="mt-3 h-[2px] bg-border">
          <div className="h-full bg-foreground transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ol>
        {steps.map((s, i) => {
          const href = safeHref(s.officialUrl);
          const checked = Boolean(done[s.id]);
          return (
            <li key={s.id} className="print-break border-b py-5">
              <div className="flex items-start gap-4">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setDone((d) => ({ ...d, [s.id]: e.target.checked }))}
                  className="mt-1.5 size-4 shrink-0 cursor-pointer accent-[var(--foreground)]"
                  aria-label={`Mark step ${i + 1} complete`}
                />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="tnum font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className={cn("text-base font-medium", checked && "text-muted-foreground line-through decoration-1")}>{s.title}</h3>
                    <Tag tone={s.phase === "test" ? "ok" : "warn"}>{s.phase === "test" ? "Needed to test" : "Production only"}</Tag>
                  </div>
                  <div className={cn(checked && "opacity-55")}>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Owner: <span className="text-foreground">{OWNER[s.responsibleParty]}</span></span>
                      <span>Effort: <span className="text-foreground">{formatRange(s.estimatedEffort)}</span></span>
                      <span>{AGENT_STATUS[s.agentActionStatus]}</span>
                      <span className="inline-flex items-baseline gap-1.5"><EvidenceLabel status={s.evidenceStatus} /><SourceRefs ids={s.sourceIds} /></span>
                    </div>
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
                      {s.instructions.map((x, j) => <li key={j}>{x}</li>)}
                    </ul>
                    {s.prerequisites.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Requires: {s.prerequisites.join("; ")}</p>}
                    <p className="mt-3 text-sm"><span className="text-muted-foreground">Expected result:</span> {s.expectedResult}</p>
                    {s.agentActionNote && <p className="mt-1 text-xs text-muted-foreground">Agent note: {s.agentActionNote}</p>}
                    {href && (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="link mt-2 inline-block text-sm">
                        Official page<span className="text-muted-foreground"> ↗</span>
                      </a>
                    )}
                    {s.blockers.length > 0 && (
                      <ul className="mt-3 space-y-1.5 border-l-2 border-bad pl-3 text-xs">
                        {s.blockers.map((b, j) => (
                          <li key={j}><span className="font-medium text-bad">{b.title}.</span> {b.resolution}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
