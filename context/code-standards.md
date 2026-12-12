# Trestel implementation standards

These are proposed conventions for the first implementation. Verify actual scripts and dependency versions from the repository before using them.

## Structure and contracts

- Use a pnpm workspace with strict TypeScript. Proposed applications are apps/web, apps/api, apps/collaboration, apps/worker and apps/copilot. Keep the privileged Linux runner separate. Add processes when their milestone starts.
- Put wire schemas in packages/contracts. Keep persistence and secret-bearing modules server-only. Separate role-specific response schemas from database types. Never serialize a full database row into the browser.
- Parse untrusted boundaries once with runtime schemas. Reject unknown fields and enforce UTF-8 byte limits. Use explicit discriminated unions for submission state, terminal verdict and infrastructure error. Exhaustively handle state transitions.
- Keep HTTP handlers thin. Put policy, state transitions and idempotency in domain functions. Inject clocks, queues, repositories, model clients and sandbox adapters so tests control failures without running candidate code.
- Use migrations with constraints, documented rollback and a reproducible synthetic seed. Store UTC instants and derive elapsed durations from monotonic time where possible. Use per-room sequence numbers for replay ordering.
- Use structured errors and trace correlation. Log internal causes privately with redaction. Do not log source, cookies, invite tokens, job descriptions, hidden inputs, model prompts or raw output.

## Invariants with required tests

| Invariant | Proof to add |
| --- | --- |
| Only an isolated runner executes submissions | API image has no runtime control socket or runner privilege. A missing sandbox fails closed. Tests use a fake adapter or dedicated integration host. |
| Role and room boundaries hold | Attempt cross-room access to every HTTP resource and socket event. Inspect actual candidate payloads for hidden data and private notes. |
| A result binds to one revision | Change the shared buffer while an earlier run is pending. Check returned source digest, result label and replay. |
| A retry has one authoritative result | Race duplicate requests, replay the outbox, expire a lease and return a late result. Expect one outcome and one terminal event. |
| Collaboration converges | Run two independent clients, reorder and repeat updates, disconnect and restore one, compare document text and checkpoint hashes. |
| AI cannot finalize a decision | Reject unknown citations, injected instructions and disallowed fields. Verify manual completion with the provider offline. |
| An ended room stays closed | Race End against Run, reconnect and edit. Only operations committed before End may finish. Preserve later results for review. |

## Engineering checks

1. Unit-test pure transitions, grade comparison, quotas, redaction, scheduling fairness and rubric validation. Use deterministic time and seeded inputs.
2. Run integration tests with real PostgreSQL and Redis. Exercise unavailable dependencies, duplicate delivery, uniqueness violations and migration from an empty database.
3. Run browser tests with separate Playwright contexts for owner, guest and unauthorized visitor. Check keyboard access, visible states and HTTP and WebSocket payloads.
4. On the dedicated Linux test host run bounded isolation checks for deadline, memory, process, output and filesystem limits, network denial and cleanup. Record active runtime and image digest. Never execute arbitrary submissions directly on a developer machine or shared CI host.
5. Keep performance checks separate from functional CI. Record git revision, environment, client locations, test duration, sample count, worker count and failures. Save raw data and assumptions alongside summaries.

## Delivery practice

Use clear change-focused commits when commits are requested. Keep unrelated formatting separate. Pin package-manager and runtime versions using the initial compatibility test, commit the lockfile and pin runner images by digest. Keep secrets in an ignored environment file or secret store. Provide a sanitized example. A proposed root verification suite includes lint, typecheck, test, integration, browser and build scripts. Record exact working commands only after running them.

Each finished unit should include its behavior, unhappy path, relevant security test, migration or rollback notes where applicable and an updated [tracker](progress-tracker.md). Mark skipped checks explicitly with the reason. A simulated result cannot close a real execution or performance requirement.

## Feature acceptance

Treat the links under [engineering references](../docs/engineering/README.md) as interface definitions. Check SQL migrations against the baseline and fixtures. Compare HTTP schemas, response projections, socket payloads and model outputs with the implementation. Document compatible extensions with their consumers.

Each feature supplies a reproducible walkthrough. Add its named commands as real scripts when specified, run them, and include the observed output in the handoff. Prefer repository-level scripts so a fresh install can follow the same steps. Use isolated records and explicit cleanup for failure drills. For UI changes inspect the actual rendered states and explain the route and role needed to see them.
