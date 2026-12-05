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
    <div>
      <div role="tablist" className="flex flex-wrap gap-x-6 gap-y-1 border-b">
        {scenarios.map((x) => (
          <button
            key={x.scenario}
            role="tab"
            aria-selected={x.scenario === active}
            onClick={() => setActive(x.scenario)}
            className={cn("-mb-px border-b-2 pb-2.5 text-sm transition-colors", x.scenario === active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {LABELS[x.scenario]}
            {x.scenario === forDistribution[distribution] && <span className="ml-1.5 font-mono text-[10.5px] text-muted-foreground">this guide</span>}
          </button>
        ))}
      </div>
      {s && (
        <div className="pt-5 text-sm leading-relaxed">
          <div className="mb-2 flex items-baseline gap-3">
            <span className="font-medium">{APPROVAL_LABEL[s.approvalRequired]}</span>
            <SourceRefs ids={s.sourceIds} />
          </div>
          <p className="max-w-3xl">{s.summary}</p>
          {s.keyDifferences.length > 0 && (
            <ul className="mt-3 max-w-3xl list-disc space-y-1 pl-5 text-muted-foreground marker:text-muted-foreground">
              {s.keyDifferences.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
