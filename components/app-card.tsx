import Link from "next/link";
import { DifficultyBadge } from "@/components/difficulty-badge";
import { ProvenanceBadge } from "@/components/provenance-badge";
import { formatDate, formatRange } from "@/lib/format";
import type { AppListItem } from "@/lib/db/repo";

const APPROVAL: Record<string, string> = { yes: "Required", no: "Not needed", conditional: "Conditional", unknown: "Unknown" };
const COLS = "md:grid md:grid-cols-[minmax(0,1.6fr)_9rem_8rem_10rem_4.5rem_6rem] md:items-center md:gap-6";

/** The guide index: one ruled row per app, readable as a table on desktop and a stacked list on mobile. */
export function AppTable({ apps }: { apps: AppListItem[] }) {
  return (
    <div className="border-t border-rule">
      <div className={`hidden py-2.5 eyebrow ${COLS}`}>
        <span>Application</span>
        <span>Difficulty</span>
        <span>Active effort</span>
        <span>Approval</span>
        <span className="text-right">Evidence</span>
        <span className="text-right">Verified</span>
      </div>
      <ul>
        {apps.map((a) => (
          <li key={a.appSlug} className="border-t first:md:border-t">
            <Link href={`/guides/${a.appSlug}`} className={`group block py-4 ${COLS}`}>
              <span className="block">
                <span className="flex items-baseline gap-3">
                  <span className="text-[17px] font-medium group-hover:text-accent">{a.name}</span>
                  <ProvenanceBadge generatedBy={a.generatedBy} />
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{a.category}</span>
              </span>
              <span className="mt-1 block md:mt-0">
                <DifficultyBadge label={a.difficultyLabel} score={a.difficultyScore} />
              </span>
              <span className="mt-1 block text-sm md:mt-0">
                {formatRange(a.activeEffort)}
                <span className="text-muted-foreground md:hidden"> active effort</span>
              </span>
              <span className="block text-sm text-muted-foreground"><span className="md:hidden">Approval: </span>{APPROVAL[a.approvalRequired] ?? "Unknown"}</span>
              <span className="tnum block text-sm md:text-right">
                {Math.round(a.evidenceCoverage)}%<span className="text-muted-foreground md:hidden"> evidence</span>
              </span>
              <span className="tnum block text-sm text-muted-foreground md:text-right">{formatDate(a.lastVerifiedAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
