"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/notice";
import { Tag, type Tone } from "@/components/tag";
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

const STAGE_TONE: Record<string, Tone> = { completed: "ok", in_progress: "ink", failed: "bad", blocked: "warn", pending: "muted", skipped: "muted" };
const LABEL = { completed: "Completed", in_progress: "In progress", failed: "Failed", blocked: "Needs input", pending: "Pending", skipped: "Skipped" };

const EV_TONE: Record<string, Tone> = { completed: "ok", started: "ink", blocked: "warn", failed: "bad", warning: "warn", info: "muted" };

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

  if (!run) return <p className="text-sm text-muted-foreground">Loading research run…</p>;
  const done = ["completed", "partial", "unsupported"].includes(run.status);

  return (
    <div>
      <p className="eyebrow">Live research</p>
      <h1 className="mt-3 text-4xl sm:text-5xl">{run.query}</h1>
      <p className="tnum mt-3 font-mono text-[11px] text-muted-foreground">
        {run.input.distributionType} · {run.input.useCase}
        {run.input.isDefaultContext && " (default context)"} · {run.sourcesRetrieved} documents retrieved
        {ACTIVE.has(run.status) && ` · ${Math.floor(elapsed / 60)}m ${elapsed % 60}s on this page`}
      </p>

      <div className="mt-8 space-y-4">
        {done && run.guideSlug && (
          <Notice tone="ink" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{run.status === "unsupported" ? "Research complete: OAuth not supported" : run.status === "partial" ? "Partial guide published; some dimensions unknown" : "Guide ready"}</p>
              <p className="text-xs text-muted-foreground">Published at a permanent, shareable link.</p>
            </div>
            <Link href={`/guides/${run.guideSlug}`} className="bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-accent">
              Open guide
            </Link>
          </Notice>
        )}
        {run.status === "failed" && (
          <Notice tone="bad" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Research stopped</p>
              <p className="text-xs">{run.error}</p>
            </div>
            <button onClick={retry} className="border border-current px-3 py-1.5 text-sm">Retry from this stage</button>
          </Notice>
        )}
        {run.status === "needs_input" && (
          <Notice>
            <p className="font-medium">Several applications match “{run.query}”. Which did you mean?</p>
            <ul className="mt-3 border-t">
              {run.candidates.map((c) => (
                <li key={c.website} className="border-b">
                  <button onClick={() => choose(c)} className="group block w-full py-3 text-left">
                    <span className="font-medium group-hover:text-accent">{c.name}</span> <span className="font-mono text-xs text-muted-foreground">{c.website}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{c.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {netError && <p className="text-sm text-bad">Connection issue: {netError} (retrying…)</p>}
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div>
          <p className="eyebrow mb-3">Stages</p>
          <ol className="border-t border-rule">
            {run.stages.map((s, i) => {
              const st = stageStatus(run, i, events);
              return (
                <li key={s.key} className="border-b py-2.5 text-sm">
                  <div className="flex items-baseline gap-3">
                    <span className="tnum font-mono text-[11px] text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <span className={st === "pending" || st === "skipped" ? "text-muted-foreground" : ""}>{s.label}</span>
                  </div>
                  <Tag tone={STAGE_TONE[st]} className={cn("ml-7 mt-1", st === "in_progress" && "animate-pulse")}>{LABEL[st]}</Tag>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="min-w-0">
          <p className="eyebrow mb-3">Agent activity · every entry is a persisted event</p>
          <ol className="max-h-[640px] overflow-y-auto border-t border-rule">
            {events.length === 0 && <li className="py-4 text-sm text-muted-foreground">Waiting for the first stage to start…</li>}
            {events.map((e) => (
              <li key={e.id} className="grid gap-x-4 border-b py-3 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                <Tag tone={EV_TONE[e.status] ?? "muted"} className="self-start pt-1">{e.status}</Tag>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-medium">{e.action}</span>
                    <span className="font-mono text-[10.5px] text-muted-foreground">{e.stage} · {new Date(e.created_at).toLocaleTimeString()}</span>
                  </div>
                  {e.source_url && /^https?:/.test(e.source_url) && (
                    <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="link font-mono text-[11px] break-all text-muted-foreground">
                      {e.source_url}
                    </a>
                  )}
                  {e.source_url && e.source_url.startsWith("/guides/") && <Link href={e.source_url} className="link text-xs">{e.source_url}</Link>}
                  {e.observation && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{e.observation}</p>}
                  {e.human_action && <p className="mt-1 text-xs text-warn">Human: {e.human_action}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-8 max-w-2xl text-xs leading-relaxed text-muted-foreground">
        Each stage runs in its own server request and is saved before the next starts. You can close this tab and come back; the run resumes from the last completed stage.
      </p>
    </div>
  );
}
