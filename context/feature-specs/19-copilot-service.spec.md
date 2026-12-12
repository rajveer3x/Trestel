# 19 Free-tier AI integration and evidence validation

Process private AI drafts asynchronously with a server-side Groq Free adapter and a reliable manual fallback.

**Build order** — [18 Structured rubric and final evaluation](18-manual-review.spec.md)

**Milestone and requirements** — M6 R6 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Copilot prompts and evaluation](../../docs/engineering/ai.md), [Output schema](../../docs/engineering/copilot.schema.json), [Threat model](../../docs/engineering/security.md), [HTTP guide](../../docs/engineering/api.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/drafts/{draftId}`, `POST /v1/drafts/{draftId}/actions`, `GET /v1/assessments/{assessmentId}/drafts`, `GET /v1/rooms/{roomId}/drafts`.

1. Create apps/copilot with its own queue and a provider adapter. Read the API key from a server-only secret. Support disabled and free-only modes. Implement five versioned prompt tasks, local schema validation, semantic checks, safe escaping and data minimization from the AI reference. Validate the requested task even if another schema branch matches.

2. Persist authorized context references, prompt and model IDs, bounded usage, draft state and human actions. Implement owner retrieval and decision endpoints. Provide a scoped way to resume pending and past drafts after reload. Use the two scoped draft listings. Filter by parent and suppress withdrawn session data before pagination. Deduplicate delivery and reconcile orphaned requests without unbounded provider retries.

3. Recheck consent, owner, room, revision, evidence window and budget before dispatch and again before exposing output. No model tools or autonomous actions. With no key, a rate limit or a malformed reply, preserve editing, grading and manual review. Provide a synthetic live connectivity check.

## Acceptance checks

- [ ] Validate all five response shapes, rejected recommendations, injected instructions, missing evidence and a stale reply. Verify opt-out makes zero provider calls and capture redacted outbound data in tests.

- [ ] Exercise disabled, timeout and 429 cases offline. Verify a real free-tier response with synthetic inputs when configured. Track missing live evidence explicitly until verified.

## Try it yourself

1. Run the new `pnpm test:copilot` and inspect the rejected citation and opt-out cases. Verify recorded metadata excludes the key and candidate content.

2. Configure the server secret privately, then run `pnpm copilot:check`. Expect one validated synthetic response or an actionable disabled/quota status. Never paste the key into chat.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain the provider boundary and why well-formed JSON still needs authorization, grounding checks and human review. Point to the relevant code and explain one trade-off.

Next in sequence is [20 Job description to reviewed assessment](20-ai-assessment.spec.md).
