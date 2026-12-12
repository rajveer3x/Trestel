# 01 Workspace, API and local services

Start Trestel from a clean checkout and tell whether the API can accept work.

**Build order** — Start here. The existing planning files are sufficient.

**Milestone and requirements** — M0 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Deployment and benchmarks](../../docs/engineering/deployment.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /health/live`, `GET /health/ready`.

1. Create a pnpm workspace with strict TypeScript, apps/api, packages/contracts, a pinned Node toolchain, one lockfile, environment validation, safe example values and ignored local secrets. Document prerequisites for macOS and Linux.

2. Define Compose services named postgres and redis with private or loopback ports, health checks and persistent named volumes. Provide pnpm dev, lint, typecheck, test and build. Bind Fastify to loopback at port 3000 for development. Add graceful shutdown and a sanitized error handler.

3. Implement independent /health/live and /health/ready. Run both dependency probes concurrently with a one-second total deadline. Avoid accumulating reconnect requests. Add a local verification script and CI workflow using disposable services and frozen dependencies.

## Acceptance checks

- [ ] From a clean directory install, run all five scripts, check health and shut down cleanly. Assert the documented response schemas and zero credentials in errors.

- [ ] Stop each dependency separately. Liveness stays 200, readiness reaches 503 within the deadline and returns to 200 on restoration without restarting the process.

## Try it yourself

1. Run `pnpm install --frozen-lockfile`, `docker compose up -d postgres redis` and `pnpm dev`. In a second terminal run `curl -i http://localhost:3000/health/ready` and expect 200.

2. Run `docker compose stop redis`. Check /health/live and /health/ready for 200 and 503. Run `docker compose start redis` and retry until ready. Repeat for postgres.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Trace a health request through Fastify and the two probes. Explain why restarting a healthy API during a database outage can make recovery harder. Point to the relevant code and explain one trade-off.

Next in sequence is [02 Migrations, data ownership and seed](02-database.spec.md).
