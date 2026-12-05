# Five-minute demo script

**Setup before recording:**
- Production site open on `/`. Tabs ready: `/guides/gmail`, `/guides/slack`, `/guides/linear-v1`.
- Pick a not-yet-researched app for the live run (e.g. **Calendly**). A run takes about 4 minutes, so start it in the first minute and come back to it.

---

**0:00–0:30 · The problem**
> "To let an AI agent act on a user's Gmail or Slack, you register an OAuth app, and sometimes it has to be approved. The real question is never 'how do I do OAuth?'. It's 'can I start today, and when can my customers connect?' Docs answer that indirectly, across dozens of pages, and the answer changes with your context."

**0:30–1:00 · Start a live run first** (it runs while we talk)
- On `/`, type **Calendly** → *Get guide*. The research page opens.
> "This is a real agent run against official docs. Every row in this log is a real, persisted event: searches, pages fetched, probes. Nothing is simulated. I'll come back to it."

**1:00–2:00 · Discovery 1: complexity depends on context** (`/guides/gmail`)
- Point at the four timelines: *active effort 2–6 days* vs *approval wait* vs *time to production*.
> "**Test-ready vs production-ready.** You can have a working Gmail connection today: 100 test users, authorisations that expire after 7 days. Public launch with mail-reading scopes means restricted-scope verification plus an annual third-party security assessment. That's months, not days."
- Scroll to the scopes: `gmail.send` is *sensitive*, `gmail.metadata` is *restricted*.
> "Same provider, different scopes, completely different difficulty. So guides are keyed by app, distribution model and permission set."
- Open `/guides/slack`, scenario switcher: internal vs public vs Marketplace.
> "Slack installs are self-serve, but new non-Marketplace commercial apps get 1 request per minute on message history. For a public AI agent, the distribution model changes what's *feasible*, not just the paperwork."

**2:00–2:50 · Discovery 2: the agent must admit missing evidence**
- Open the evidence labels legend, then the Gmail CASA cost line (*documented, with caveat*).
> "Every claim carries its own label: Tested, Documented, Secondary, Estimated, Unverified, Blocked. One official link can't vouch for ten guesses."
- Open `/guides/linear` (AI-generated badge and notice) → difficulty **Incomplete**.
> "Linear publishes no compliance requirements, so the pipeline left that dimension blank instead of inventing a number. The 'Public toggle' claim exists only in third-party guides, so it's labelled Secondary and flagged as an open question."
> "One honest caveat: code proves a cited page was *retrieved*, not that it *supports* the claim. So I audited 25 claims by hand: no false claims, one understatement. It was caused by a docs page truncated at fetch time, and it's documented."

**2:50–3:40 · Discovery 3: real API testing found what simulation missed**
> "The whole state machine passed with a scripted test double. The first real run failed anyway: the API rejected the schema twice. First too many union-typed parameters, then a grammar too large to compile. The fix was to split drafting into four smaller structured parts, with a validated JSON fallback."
> "Real runs also showed the HTTP probe calling Linear's console 'publicly accessible'. It was a JavaScript shell showing 'Loading…'. Our Playwright script made the same mistake on Notion. Now a blank page is 'unknown', never 'accessible'."

**3:40–4:30 · Back to the live run: incremental research and versioned guides**
- Return to the research tab. The run should be in drafting or verification.
> "Each stage is one bounded request, saved before the next starts. That makes it serverless-safe and resumable: a failed stage retries from where it stopped. Verification is code: citations must be retrieved documents, unsupported 'tested' labels get downgraded, unsourced scopes are dropped."
- Click *Open guide* → copy link → open it in a private window.
> "It's persisted at a permanent URL."
- Open `/guides/linear-v1`: "a newer version exists".
> "Refreshing publishes a new version and the old link keeps working. That's what makes re-verifying 100 guides monthly safe."

**4:30–5:00 · Cost, safety, what's next**
> "A guide costs about $2.50–2.80 at list price and takes about 4 minutes on Opus 5.5. Sonnet was a third of the cost with the same score, but thinner official evidence, so Opus stays the default. Spending is capped per visitor, per day and per budget, and identical requests share one run."
> "Next: a human review queue before AI guides are promoted, monthly re-verification with diffs on high-impact claims, and developer feedback that turns 'this worked' into Tested evidence."

---
**If the live run isn't finished:** show `/research/<id>` of the Linear refresh run and say the run continues server-side stage by stage. The page reattaches when reopened.
