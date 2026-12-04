import type { Usage } from "./provider";

/**
 * List prices in USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing (read 2026-12-04).
 * Web search: $10 per 1,000 searches. Web fetch: no charge beyond tokens. Thinking tokens are billed as output tokens.
 */
export const MODEL_PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite5m: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2, cacheWrite5m: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite5m: 2.5 },
};
export const WEB_SEARCH_USD = 10 / 1000;

/** Cost at list price. Unknown models are priced as the default (Opus 5.5) so budgets err on the safe side. */
export function costUsd(model: string, u: Usage): number {
  const p = MODEL_PRICES[model] ?? MODEL_PRICES["claude-opus-5-5"];
  return (
    (u.inputTokens * p.in + u.outputTokens * p.out + (u.cacheReadTokens ?? 0) * p.cacheRead + (u.cacheWriteTokens ?? 0) * p.cacheWrite5m) / 1e6 +
    (u.webSearchRequests ?? 0) * WEB_SEARCH_USD
  );
}
