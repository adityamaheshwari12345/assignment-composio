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

export type ResearchResult = {
  notes: string;
  sources: RetrievedSource[];
  toolCalls: ToolCallLog[];
  usage: { inputTokens: number; outputTokens: number };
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
    usage: { inputTokens: number; outputTokens: number };
  }>;
}

export class ResearchConfigError extends Error {}
export class ResearchProviderError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}
