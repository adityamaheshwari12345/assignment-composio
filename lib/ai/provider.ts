import type { z } from "zod";

/** A document the research tool ACTUALLY retrieved during this run. */
export type RetrievedSource = {
  url: string;
  title: string;
  kind: "search_result" | "fetched";
  /** Fetched plain text (truncated) — used for mechanical quote verification. Null for search results. */
  text: string | null;
  retrievedAt: string;
};

export type ToolCallLog = {
  tool: "web_search" | "web_fetch";
  input: string;
  status: "completed" | "failed";
  detail: string;
};

/** Token and tool usage as reported by the provider API. Optional fields are absent for providers that don't report them. */
export type Usage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  apiCalls?: number;
};

export function addUsage(target: Usage, src: Usage): Usage {
  target.inputTokens += src.inputTokens;
  target.outputTokens += src.outputTokens;
  for (const k of ["cacheReadTokens", "cacheWriteTokens", "webSearchRequests", "webFetchRequests", "apiCalls"] as const) {
    if (src[k] != null) target[k] = (target[k] ?? 0) + (src[k] ?? 0);
  }
  return target;
}

export function diffUsage(after: Usage, before: Usage): Usage {
  const d: Usage = { inputTokens: after.inputTokens - before.inputTokens, outputTokens: after.outputTokens - before.outputTokens };
  for (const k of ["cacheReadTokens", "cacheWriteTokens", "webSearchRequests", "webFetchRequests", "apiCalls"] as const) {
    if (after[k] != null) d[k] = (after[k] ?? 0) - (before[k] ?? 0);
  }
  return d;
}

export type ResearchResult = {
  notes: string;
  sources: RetrievedSource[];
  toolCalls: ToolCallLog[];
  usage: Usage;
};

export type ResearchRequest = {
  system: string;
  prompt: string;
  maxSearches: number;
  maxFetches: number;
  blockedDomains?: string[];
};

/**
 * Swappable research engine. The pipeline only depends on this interface,
 * so another LLM + search/retrieval service can be plugged in later.
 */
export interface ResearchProvider {
  readonly name: string;
  /** Tool-enabled research turn: real web search + fetch. Returns notes plus provenance of everything retrieved. */
  research(req: ResearchRequest): Promise<ResearchResult>;
  /** No tools. Structured extraction validated against a Zod schema. */
  extract<S extends z.ZodType>(args: { system: string; prompt: string; schema: S; maxTokens?: number }): Promise<{
    data: z.infer<S>;
    usage: Usage;
  }>;
}

export class ResearchConfigError extends Error {}
export class ResearchProviderError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}
