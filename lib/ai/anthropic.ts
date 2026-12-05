import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import {
  ResearchConfigError,
  ResearchProviderError,
  type ResearchProvider,
  type ResearchRequest,
  type ResearchResult,
  type RetrievedSource,
  type ToolCallLog,
  type Usage,
  addUsage,
} from "./provider";

const DEFAULT_MODEL = process.env.RESEARCH_MODEL || "claude-opus-5-5";

/** Map the API's usage object (incl. cache and server-tool counters) to our Usage. */
function apiUsage(u: Anthropic.Beta.BetaUsage): Usage {
  return {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    webSearchRequests: u.server_tool_use?.web_search_requests ?? 0,
    webFetchRequests: u.server_tool_use?.web_fetch_requests ?? 0,
    apiCalls: 1,
  };
}
const emptyUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0 });
const FETCH_TEXT_LIMIT = 40_000;
const MAX_PAUSE_RESUMES = 4;

function mapError(e: unknown): never {
  if (e instanceof Anthropic.AuthenticationError)
    throw new ResearchProviderError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.", false);
  if (e instanceof Anthropic.PermissionDeniedError)
    throw new ResearchProviderError("The API key lacks permission for this model or for web search/fetch (enable them in the Claude Console).", false);
  if (e instanceof Anthropic.RateLimitError)
    throw new ResearchProviderError("The research provider is rate limiting requests. Retry in a minute.", true);
  if (e instanceof Anthropic.BadRequestError) throw new ResearchProviderError(`Research request rejected: ${e.message}`, false);
  if (e instanceof Anthropic.InternalServerError) throw new ResearchProviderError("The research provider had a server error.", true);
  if (e instanceof Anthropic.APIConnectionError) throw new ResearchProviderError("Could not reach the research provider (network/timeout).", true);
  if (e instanceof Anthropic.APIError) throw new ResearchProviderError(`Research provider error ${e.status}: ${e.message}`, true);
  throw e;
}

export class AnthropicResearchProvider implements ResearchProvider {
  readonly name: string;
  private client: Anthropic;
  private model: string;

  constructor(opts: { model?: string } = {}) {
    this.model = opts.model ?? DEFAULT_MODEL;
    this.name = `anthropic:${this.model}`;
    if (!process.env.ANTHROPIC_API_KEY) throw new ResearchConfigError("ANTHROPIC_API_KEY is not configured");
    this.client = new Anthropic({ timeout: 280_000, maxRetries: 1 });
  }

  async research(req: ResearchRequest): Promise<ResearchResult> {
    const tools: Anthropic.Beta.BetaToolUnion[] = [
      {
        type: "web_search_20260209",
        name: "web_search",
        max_uses: req.maxSearches,
        // Direct calls only, so every retrieved result lands in the response and can be logged as provenance.
        allowed_callers: ["direct"],
        ...(req.blockedDomains?.length ? { blocked_domains: req.blockedDomains } : {}),
      },
      {
        type: "web_fetch_20260209",
        name: "web_fetch",
        max_uses: req.maxFetches,
        max_content_tokens: 12_000,
        allowed_callers: ["direct"],
        ...(req.blockedDomains?.length ? { blocked_domains: req.blockedDomains } : {}),
      },
    ];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: req.prompt }];
    const sources: RetrievedSource[] = [];
    const toolCalls: ToolCallLog[] = [];
    const pending = new Map<string, ToolCallLog>();
    const textParts: string[] = [];
    const usage = emptyUsage();

    for (let turn = 0; turn <= MAX_PAUSE_RESUMES; turn++) {
      let msg: Anthropic.Beta.BetaMessage;
      try {
        msg = await this.client.beta.messages
          .stream({
            model: this.model,
            max_tokens: 16_000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            system: req.system,
            tools,
            messages,
          })
          .finalMessage();
      } catch (e) {
        mapError(e);
      }
      addUsage(usage, apiUsage(msg.usage));
      if (msg.stop_reason === "refusal")
        throw new ResearchProviderError("The model declined this research request.", false);

      for (const block of msg.content) {
        if (block.type === "server_tool_use" && (block.name === "web_search" || block.name === "web_fetch")) {
          const input = block.input as { query?: string; url?: string };
          const log: ToolCallLog = { tool: block.name, input: input.query ?? input.url ?? "", status: "completed", detail: "" };
          pending.set(block.id, log);
          toolCalls.push(log);
        } else if (block.type === "web_search_tool_result") {
          const log = pending.get(block.tool_use_id);
          if (Array.isArray(block.content)) {
            for (const r of block.content) {
              sources.push({ url: r.url, title: r.title, kind: "search_result", text: null, retrievedAt: new Date().toISOString() });
            }
            if (log) log.detail = `${block.content.length} results`;
          } else if (log) {
            log.status = "failed";
            log.detail = `search error: ${block.content.error_code}`;
          }
        } else if (block.type === "web_fetch_tool_result") {
          const log = pending.get(block.tool_use_id);
          const c = block.content;
          if (c.type === "web_fetch_result") {
            const src = c.content.source;
            const text = src.type === "text" ? src.data.slice(0, FETCH_TEXT_LIMIT) : null;
            sources.push({
              url: c.url,
              title: c.content.title ?? c.url,
              kind: "fetched",
              text,
              retrievedAt: c.retrieved_at ?? new Date().toISOString(),
            });
            if (log) log.detail = text ? `fetched ${text.length} chars` : "fetched (PDF)";
          } else if (log) {
            log.status = "failed";
            log.detail = `fetch error: ${c.error_code}`;
          }
        } else if (block.type === "text") {
          textParts.push(block.text);
        }
      }

      if (msg.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: msg.content });
        continue;
      }
      if (msg.stop_reason === "max_tokens") textParts.push("\n[Notes truncated: output limit reached]");
      break;
    }

    return { notes: textParts.join("\n").trim(), sources, toolCalls, usage };
  }

  async extract<S extends z.ZodType>(args: { system: string; prompt: string; schema: S; maxTokens?: number }) {
    let msg;
    try {
      msg = await this.client.beta.messages
        .stream({
          model: this.model,
          max_tokens: args.maxTokens ?? 32_000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          thinking: { type: "adaptive" },
          output_config: { effort: "medium", format: betaZodOutputFormat(args.schema) },
          system: args.system,
          messages: [{ role: "user", content: args.prompt }],
        })
        .finalMessage();
    } catch (e) {
      // Schema too large/complex for constrained decoding → validated JSON mode instead.
      if (e instanceof Anthropic.BadRequestError && /grammar is too large|union types|schema/i.test(e.message)) {
        return this.extractJson(args);
      }
      mapError(e);
    }
    if (msg.stop_reason === "refusal") throw new ResearchProviderError("The model declined to produce structured output.", false);
    if (msg.stop_reason === "max_tokens")
      throw new ResearchProviderError("Structured output was truncated (max_tokens). Retry; the run will resume from this stage.", true);
    const parsed = msg.parsed_output as z.infer<S> | null;
    if (!parsed) throw new ResearchProviderError("The model returned output that did not match the schema.", true);
    return { data: parsed, usage: apiUsage(msg.usage) };
  }

  /** Plain-JSON extraction validated with Zod, with one repair round. Used only when constrained decoding is rejected. */
  private async extractJson<S extends z.ZodType>(args: { system: string; prompt: string; schema: S; maxTokens?: number }): Promise<{
    data: z.infer<S>;
    usage: Usage;
  }> {
    const jsonSchema = JSON.stringify(z.toJSONSchema(args.schema));
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      { role: "user", content: `${args.prompt}\n\nRespond with ONLY a JSON object (no prose, no code fences) that validates against this JSON Schema:\n${jsonSchema}` },
    ];
    const usage = emptyUsage();
    let lastProblem = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      let msg: Anthropic.Beta.BetaMessage;
      try {
        msg = await this.client.beta.messages
          .stream({
            model: this.model,
            max_tokens: args.maxTokens ?? 32_000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            system: args.system,
            messages,
          })
          .finalMessage();
      } catch (e) {
        mapError(e);
      }
      addUsage(usage, apiUsage(msg.usage));
      if (msg.stop_reason === "refusal") throw new ResearchProviderError("The model declined to produce structured output.", false);
      if (msg.stop_reason === "max_tokens") throw new ResearchProviderError("JSON output was truncated (max_tokens). Retry; the run resumes from this stage.", true);
      const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      const body = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
      let problem: string;
      try {
        const result = args.schema.safeParse(JSON.parse(body));
        if (result.success) return { data: result.data as z.infer<S>, usage };
        problem = result.error.issues.slice(0, 25).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
      } catch (e) {
        problem = `Invalid JSON: ${(e as Error).message}`;
      }
      lastProblem = problem;
      messages.push({ role: "assistant", content: msg.content }, { role: "user", content: `That output failed validation:\n${problem}\nReturn the corrected complete JSON object only.` });
    }
    throw new ResearchProviderError(`The model returned malformed output that did not match the schema after a repair attempt (JSON fallback mode). Last problems: ${lastProblem.slice(0, 600)}`, true);
  }

}

export function getResearchProvider(opts: { model?: string } = {}): ResearchProvider {
  return new AnthropicResearchProvider(opts);
}
