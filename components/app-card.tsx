import Link from "next/link";
import { ArrowRight, Clock, ShieldCheck } from "lucide-react";
import { DifficultyBadge } from "@/components/difficulty-badge";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { APPROVAL_LABEL, formatDate, formatRange } from "@/lib/format";
import type { AppListItem } from "@/lib/db/repo";

export function AppMonogram({ name }: { name: string }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted font-semibold text-foreground/80">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function AppCard({ app }: { app: AppListItem }) {
  return (
    <Link
      href={`/guides/${app.appSlug}`}
      className="group flex flex-col gap-4 rounded-xl border bg-card p-4 transition hover:border-primary/40 hover:shadow-sm"
    >
      <div className="flex items-start gap-3">
        <AppMonogram name={app.name} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-tight">{app.name}</h3>
          <p className="text-xs text-muted-foreground">{app.category}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <DifficultyBadge label={app.difficultyLabel} score={app.difficultyScore} />
            <ProvenanceBadge generatedBy={app.generatedBy} />
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Clock className="size-3.5" />
          <dd>
            <span className="text-foreground">{formatRange(app.activeEffort)}</span> active effort
          </dd>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          <dd className="text-foreground">{APPROVAL_LABEL[app.approvalRequired] ?? "Approval unknown"}</dd>
        </div>
      </dl>
      <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span>
          Verified {formatDate(app.lastVerifiedAt)} · {app.evidenceCoverage}% evidence
        </span>
        <span className="flex items-center gap-1 font-medium text-primary">
          View guide <ArrowRight className="size-3 transition group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
