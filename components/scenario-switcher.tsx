"use client";

import { useState } from "react";
import { SourceRefs } from "@/components/evidence-label";
import { APPROVAL_LABEL } from "@/lib/format";
import type { Guide } from "@/lib/schemas/guide";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = {
  internal_testing: "Personal / internal testing",
  public_multi_user: "Public multi-user app",
  marketplace: "Marketplace distribution",
  sensitive_data: "Sensitive / restricted data",
};
const forDistribution: Record<string, string> = { internal: "internal_testing", public: "public_multi_user", marketplace: "marketplace", unspecified: "public_multi_user" };

export function ScenarioSwitcher({ scenarios, distribution }: { scenarios: Guide["scenarios"]; distribution: string }) {
  const initial = scenarios.find((s) => s.scenario === forDistribution[distribution])?.scenario ?? scenarios[0]?.scenario;
  const [active, setActive] = useState(initial);
  const s = scenarios.find((x) => x.scenario === active);
  if (!scenarios.length) return <p className="text-sm text-muted-foreground">No scenario-specific guidance was established.</p>;
  return (
    <div className="rounded-xl border bg-card">
      <div role="tablist" className="flex flex-wrap gap-1 border-b p-1.5">
        {scenarios.map((x) => (
          <button
            key={x.scenario}
            role="tab"
            aria-selected={x.scenario === active}
            onClick={() => setActive(x.scenario)}
            className={cn("rounded-md px-2.5 py-1.5 text-xs font-medium", x.scenario === active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
          >
            {LABELS[x.scenario]}
            {x.scenario === forDistribution[distribution] && <span className="ml-1 opacity-70">(this guide)</span>}
          </button>
        ))}
      </div>
      {s && (
        <div className="p-4 text-sm">
          <div className="mb-2 flex items-center gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">{APPROVAL_LABEL[s.approvalRequired]}</span>
            <SourceRefs ids={s.sourceIds} />
          </div>
          <p>{s.summary}</p>
          {s.keyDifferences.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {s.keyDifferences.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
