# Research performance audit

Date: 2026-12-04. Pipeline frozen; nothing below has been applied to the default pipeline unless stated.

## Data sources and what is measured vs estimated

| Figure | Source | Status |
|---|---|---|
| Tokens per run (in/out) for the three original runs | `state.usage`, summed from API `usage` objects | **Measured.** Excludes failed stage attempts (see "metering gap") |
| Searches and fetches for the original runs | Persisted event log (`Searched:` / `Fetched page` events) | **Measured** |
| Stage durations for the original runs | Event timestamps | **Measured** (±1 s) |
| Per-stage tokens, searches, fetches, API calls, cache tokens | `state.stageMetrics`, added after the original runs, then used in the benchmark | **Measured** (benchmark runs only) |
| Cost | Measured tokens × list price ([pricing page](https://platform.claude.com/docs/en/about-claude/pricing), read 2026-12-04): Opus 5.5 $4 / $20 per MTok, Sonnet 5.5 $2 / $10, web search $10 per 1,000, web fetch free | **Calculated at list price.** Not read from an invoice |
| Thinking ("reasoning") tokens | The API does not report them separately; they are billed inside `output_tokens` | **Estimated** only (below) |

## The three original runs (Opus 5.5)

| Run | Input | Output | Searches | Fetches (failed) | Wall time | Cost at list price |
|---|---|---|---|---|---|---|
| Asana v1 | 367,992 | 52,118 | 6 | 11 (2) | 11 min 35 s, incl. 3 failed drafting attempts and time spent fixing them | $2.57 counted; failed attempts not metered, estimated at about +$0.7 more |
| Linear v1 | 423,109 | 52,762 | 7 | 11 (3) | 4 min 28 s | $2.82 |
| Linear v2 (refresh) | 397,872 | 51,958 | 7 | 11 (2) | 4 min 11 s | $2.70 |

Stage times (Linear v2): discovery 39 s · OAuth research 62 s · approval research 42 s · investigation 1 s · drafting 105 s · verification <1 s.

## Instrumented benchmark: Asana, same day, same pipeline, two models

`scripts/benchmark.ts` runs the production pipeline code against an isolated database (`*bench*` only) and writes `docs/benchmarks/asana-<model>.json`.

| Stage | Opus 5.5 time | Opus in / out | Opus cost | Sonnet 5.5 time | Sonnet in / out | Sonnet cost |
|---|---|---|---|---|---|---|
| Discovery | 35.8 s | 56,013 / 3,773 | $0.32 | 21.7 s | 19,561 / 2,582 | $0.07 |
| OAuth research | 52.9 s | 128,228 / 5,142 | $0.64 | 31.3 s | 81,177 / 4,587 | $0.22 |
| Approval research | 43.9 s | 104,006 / 4,867 | $0.54 | 29.4 s | 66,340 / 3,985 | $0.19 |
| Investigation (HTTP probes) | 1.1 s | – | – | 0.8 s | – | – |
| Drafting (4 parallel calls) | 105.0 s | 63,825 / 37,681 | $1.01 | 47.3 s | 59,117 / 25,095 | $0.37 |
| Verification (code) | 0.2 s | – | – | 0.1 s | – | – |
| **Total** | **239 s** | **352,072 / 51,463** | **$2.51** | **131 s** | **226,195 / 36,249** | **$0.85** |
| Searches / fetches / API calls | | 7 / 10 / 8 | | | 4 / 9 / 8 | |
| Cache read / write tokens | | 0 / 0 | | | 0 / 0 | |

### Where the tokens go
- **82% of input tokens are the three web-research stages** (288k of 352k on Opus). Each of these stages is **one API call**. Inside that call, the server-side tool loop re-reads its growing context (search results plus fetched pages capped at 12k tokens each) on every iteration, and `input_tokens` counts every re-read. Four fetched pages read across several iterations accounts for the 100k+ per stage.
- **73% of output tokens are drafting** (37.7k). The published guide JSON is about 78 KB, roughly 20–25k tokens. The rest, an estimated 12–18k tokens, is adaptive thinking at effort `medium`. That is an estimate: thinking is not reported separately.
- **Repeated context in parallel drafting.** Each of the 4 drafting calls receives the same base prompt (discovery, both research notes, source registry and investigation log), about 15k tokens, so roughly 45k input tokens per run are repeats. Prompt caching cannot help while the 4 calls start at the same moment, because a cache entry only exists once the first response begins.
- **Cache utilisation: 0%.** No request sets `cache_control`.
- **Search and fetch:** 6–7 searches per run cost $0.06–0.07. Fetches are free, but 2–3 per run fail with `url_not_in_prior_context` (the tool only fetches URLs seen earlier in the conversation). These failures are harmless and logged.

### Model comparison (n = 1 app, so indicative only)

| | Opus 5.5 | Sonnet 5.5 |
|---|---|---|
| Cost / latency | $2.51 / 239 s | **$0.85 / 131 s** (−66% / −45%) |
| Difficulty | Moderate 45 (2/2/2/3/2) | Moderate 45 (2/2/2/3/2), identical breakdown |
| Evidence coverage | **88.8%** | 77.4% |
| Official pages fetched / official sources cited | **6 / 13 of 18** | 3 / 11 of 22 |
| Secondary sources cited | 3 | 10 |
| High-impact facts (endpoints, PKCE rule, 1 h token, App Directory "initial response within one week", Publish-vs-Share contradiction, Composio managed OAuth) | All correct | All correct, checked by hand against Asana docs. Sonnet also correctly reported the `default` scope, which requires "Full permissions" |
| Source quality | Cited one weak source (a GitHub issue in someone else's take-home repo), correctly labelled Secondary | Cited the same issue plus a random GitHub PR, both labelled Secondary |

**Decision: keep Opus 5.5 as the default.** The facts I checked matched, but Sonnet fetched half as many official pages and leaned more on third-party sources. Evidence coverage is a core product promise. Sonnet stays available through `RESEARCH_MODEL=claude-sonnet-5-5` for cost-sensitive deployments or batch backfills that a human reviews.

## Optimisation opportunities (not applied, in order of expected value)

| # | Change | Expected effect | Risk |
|---|---|---|---|
| 1 | Turn on automatic prompt caching for the research calls | Server-tool loop iterations re-read their prefix from cache at 0.05× input price. Potentially a large share of the ~230k research input tokens; **must be measured** with `cache_read_input_tokens` | Low: request flag only, no change to outputs |
| 2 | Use Sonnet 5.5 for **discovery only** (identification, not evidence) | About −$0.25 and −14 s per run | Low: discovery output is validated and repeated by later stages |
| 3 | Draft one part first (cache write), then the other three in parallel (cache reads) | About −$0.17 per run on Opus (~7%), at the cost of +30–50 s latency | Medium: latency trade-off |
| 4 | Raise `max_content_tokens` for official-domain fetches | Accuracy, not cost: a truncated Linear page caused a missed fact (see `evidence-audit.md`). Costs more input | Medium: cost goes up |
| 5 | Batch API (−50%) for scheduled monthly re-verification | Halves the cost of the 100-guide roadmap's refresh loop. Not usable for interactive runs | Low |
| 6 | Filter source quality (skip GitHub issues/PRs and SEO blogs when official docs exist) | Better evidence, fewer weak citations | Low |
| 7 | Meter failed stage attempts too | Accurate cost reporting (the Asana run under-reports) | None |

**Planning numbers:** about $2.5–2.8 per guide on Opus 5.5 and about $0.85 on Sonnet 5.5, at list price. 100 guides would cost roughly $250–280 or $85, before caching or batch discounts.

## Spending controls now in place
See README → Security. Per-requester hourly limit, a global daily run cap, a daily spend budget checked before every new run, retry and paid stage, at most 2 retries per run, a 24 h refresh cooldown per guide, and de-duplication of in-flight identical requests. A provider-side monthly spend limit for the API key's workspace should also be set in the Claude Console.
