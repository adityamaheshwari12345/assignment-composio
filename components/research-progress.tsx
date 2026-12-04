"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Ban, CheckCircle2, Circle, ExternalLink, Info, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Stage = { key: string; label: string };
type RunView = {
  id: string;
  query: string;
  status: "queued" | "running" | "needs_input" | "completed" | "partial" | "failed" | "unsupported";
  currentStage: string;
  stages: Stage[];
  error: string | null;
  guideSlug: string | null;
  candidates: { name: string; website: string; description: string }[];
  input: { useCase: string; distributionType: string; requestedPermissions: string[]; isDefaultContext: boolean };
  sourcesRetrieved: number;
  busy: boolean;
  startedAt: string;
};
type Ev = { id: string; stage: string; action: string; status: string; source_url: string | null; observation: string | null; human_action: string | null; created_at: string };

const ACTIVE = new Set(["queued", "running"]);

function stageStatus(run: RunView, idx: number, events: Ev[]): "completed" | "in_progress" | "failed" | "blocked" | "pending" | "skipped" {
  const cur = run.currentStage === "done" ? run.stages.length : run.stages.findIndex((s) => s.key === run.currentStage);
  const key = run.stages[idx].key;
  const touched = events.some((e) => e.stage === key);
  if (run.currentStage === "done" || ["completed", "partial", "unsupported"].includes(run.status)) {
    return touched || idx < cur ? "completed" : "skipped";
  }
  if (idx < cur) return "completed";
  if (idx > cur) return "pending";
  if (run.status === "failed") return "failed";
  if (run.status === "needs_input") return "blocked";
  return "in_progress";
}

const ICON = {
  completed: <CheckCircle2 className="size-4 text-emerald-600" />,
  in_progress: <Loader2 className="size-4 animate-spin text-primary" />,
  failed: <XCircle className="size-4 text-red-600" />,
  blocked: <Ban className="size-4 text-amber-600" />,
  pending: <Circle className="size-4 text-zinc-300" />,
  skipped: <Circle className="size-4 text-zinc-200" />,
};
const LABEL = { completed: "Completed", in_progress: "In progress", failed: "Failed", blocked: "Needs input", pending: "Pending", skipped: "Skipped" };

const EV_STYLE: Record<string, string> = {
  completed: "text-emerald-700",
  started: "text-primary",
  blocked: "text-amber-700",
  failed: "text-red-700",
  warning: "text-amber-700",
  info: "text-muted-foreground",
};

export function ResearchProgress({ runId }: { runId: string }) {
  const router = useRouter();
  const [run, setRun] = useState<RunView | null>(null);
  const [events, setEvents] = useState<Ev[]>([]);
  const [netError, setNetError] = useState<string | null>(null);
  const lastId = useRef(0);
  const driving = useRef(false);
  const [elapsed, setElapsed] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [r, e] = await Promise.all([
        fetch(`/api/research/${runId}`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`/api/research/${runId}/events?after=${lastId.current}`, { cache: "no-store" }).then((x) => x.json()),
      ]);
      if (r.error) throw new Error(r.error);
      setRun(r);
      if (e.events?.length) {
        lastId.current = Math.max(lastId.current, Number(e.events[e.events.length - 1].id));
        // Polling and the stage driver can fetch overlapping ranges concurrently — merge by id.
        setEvents((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...(e.events as Ev[]).filter((x) => !seen.has(x.id))];
        });
      }
      setNetError(null);
      return r as RunView;
    } catch (err) {
      setNetError((err as Error).message);
      return null;
    }
  }, [runId]);

  // Drive the pipeline: one stage per request, persisted server-side.
  const drive = useCallback(async () => {
    if (driving.current) return;
    driving.current = true;
    try {
      for (let i = 0; i < 12; i++) {
        const r = await refresh();
        if (!r || !ACTIVE.has(r.status)) break;
        if (r.busy) {
          await new Promise((res) => setTimeout(res, 3000));
          continue;
        }
        await fetch(`/api/research/${runId}/advance`, { method: "POST" }).catch(() => null);
      }
    } finally {
      driving.current = false;
      await refresh();
    }
  }, [refresh, runId]);

  useEffect(() => {
    void drive();
    const poll = setInterval(() => void refresh(), 2000);
    const tick = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [drive, refresh]);

  async function retry() {
    await fetch(`/api/research/${runId}/retry`, { method: "POST" });
    void drive();
  }
  async function choose(c: { website: string }) {
    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: c.website, useCase: run?.input.isDefaultContext ? "" : run?.input.useCase, distributionType: run?.input.distributionType, requestedPermissions: run?.input.requestedPermissions }),
    });
    const data = await res.json();
    if (res.ok) router.push(data.existingGuide ? data.guideUrl : data.researchUrl);
    else setNetError(data.error);
  }

  if (!run) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading research run…</div>;
  const done = ["completed", "partial", "unsupported"].includes(run.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Live research</p>
        <h1 className="text-2xl font-semibold tracking-tight">Researching “{run.query}”</h1>
        <p className="text-sm text-muted-foreground">
          {run.input.distributionType} distribution · {run.input.useCase}
          {run.input.isDefaultContext && " (default context)"} · {run.sourcesRetrieved} documents retrieved
          {ACTIVE.has(run.status) && ` · ${Math.floor(elapsed / 60)}m ${elapsed % 60}s on this page`}
        </p>
      </div>

      {done && run.guideSlug && (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-emerald-900">
            <p className="font-medium">{run.status === "unsupported" ? "Research complete — OAuth not supported" : run.status === "partial" ? "Partial guide published (some dimensions unknown)" : "Guide ready"}</p>
            <p className="text-xs">Persisted at a permanent, shareable URL.</p>
          </div>
          <Link href={`/guides/${run.guideSlug}`} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
            Open guide <ArrowRight className="size-4" />
          </Link>
        </div>
      )}
      {run.status === "failed" && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-red-900">
            <p className="font-medium">Research stopped</p>
            <p className="text-xs">{run.error}</p>
          </div>
          <Button variant="outline" onClick={retry}><RotateCcw /> Retry from this stage</Button>
        </div>
      )}
      {run.status === "needs_input" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-medium text-amber-900">Several applications match “{run.query}”. Which one did you mean?</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {run.candidates.map((c) => (
              <button key={c.website} onClick={() => choose(c)} className="rounded-lg border bg-card p-3 text-left hover:border-primary/50">
                <p className="font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">{c.website}</p>
                <p className="mt-1 text-xs">{c.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}
      {netError && <p className="text-sm text-red-700">Connection issue: {netError} (retrying…)</p>}

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <ol className="space-y-1 rounded-xl border bg-card p-3">
          {run.stages.map((s, i) => {
            const st = stageStatus(run, i, events);
            return (
              <li key={s.key} className={cn("flex items-center gap-2 rounded-md px-2 py-2 text-sm", st === "in_progress" && "bg-primary/5")}>
                {ICON[st]}
                <span className={cn("flex-1", st === "pending" || st === "skipped" ? "text-muted-foreground" : "")}>{s.label}</span>
                <span className="text-[11px] text-muted-foreground">{LABEL[st]}</span>
              </li>
            );
          })}
        </ol>

        <div className="rounded-xl border bg-card">
          <div className="border-b px-4 py-2.5 text-sm font-medium">Agent activity <span className="text-xs font-normal text-muted-foreground">— every entry is a real, persisted event</span></div>
          <ol className="max-h-[560px] divide-y overflow-y-auto">
            {events.length === 0 && <li className="p-4 text-sm text-muted-foreground">Waiting for the first stage to start…</li>}
            {events.map((e) => (
              <li key={e.id} className="px-4 py-2.5 text-sm">
                <div className="flex items-start gap-2">
                  {e.status === "failed" ? <XCircle className="mt-0.5 size-3.5 shrink-0 text-red-600" /> : e.status === "blocked" || e.status === "warning" ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" /> : e.status === "info" ? <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /> : e.status === "started" ? <Circle className="mt-0.5 size-3.5 shrink-0 text-primary" /> : <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className={cn("font-medium", EV_STYLE[e.status])}>{e.action}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{e.stage} · {new Date(e.created_at).toLocaleTimeString()}</span>
                    </div>
                    {e.source_url && /^https?:/.test(e.source_url) && (
                      <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] break-all text-primary hover:underline">
                        {e.source_url} <ExternalLink className="size-2.5 shrink-0" />
                      </a>
                    )}
                    {e.source_url && e.source_url.startsWith("/guides/") && <Link href={e.source_url} className="text-xs text-primary hover:underline">{e.source_url}</Link>}
                    {e.observation && <p className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">{e.observation}</p>}
                    {e.human_action && <p className="mt-0.5 text-xs text-amber-800">→ Human: {e.human_action}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Each stage runs in its own server request and is saved before the next starts, so you can close this tab and come back — the run resumes from the last completed stage.
      </p>
    </div>
  );
}
