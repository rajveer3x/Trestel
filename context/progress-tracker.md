# Trestel build order

**Next up is [06 Interview dashboard and room creation](feature-specs/06-interview-workspace.spec.md).** Features 01–05 are verified locally. The remaining 22 units are planned. See the [local setup and verification commands](../README.md). Deployment and interview workload measurements remain open.

## How to run one feature

> Implement context/feature-specs/06-interview-workspace.spec.md. Read AGENTS.md and the six context files first. Run the acceptance checks, update the tracker and give me the four-part learning handoff.

For subsequent features, replace the path with the next linked file. The previous spec is the entry condition, including its earlier dependencies. Check its actual behavior before starting. Work through the sequence one file per request. The guide at [docs/engineering](../docs/engineering/README.md) explains which source controls each decision.

## Implementation queue

| Feature | Milestone | Requirements | Status |
| --- | --- | --- | --- |
| [01 Workspace, API and local services](feature-specs/01-foundation.spec.md) | M0 | R7 | Verified |
| [02 Migrations, data ownership and seed](feature-specs/02-database.spec.md) | M0 | R1, R2 | Verified |
| [03 The shared interface and responsive shell](feature-specs/03-interface.spec.md) | M0 | R2, R3 | Verified |
| [04 Sign-in, sessions and authorization](feature-specs/04-authentication.spec.md) | M1 | R2 | Verified |
| [05 Assessment library and question editor](feature-specs/05-assessment-authoring.spec.md) | M1 | R1 | Verified |
| [06 Interview dashboard and room creation](feature-specs/06-interview-workspace.spec.md) | M1 | R1, R2 | Planned |
| [07 Private invitation and candidate lobby](feature-specs/07-invitations.spec.md) | M1 | R2 | Planned |
| [08 Start, timing and end of interview](feature-specs/08-room-lifecycle.spec.md) | M2 | R2, R3 | Planned |
| [09 Live Monaco editor and peer presence](feature-specs/09-collaborative-editor.spec.md) | M2 | R3 | Planned |
| [10 Reconnection and immutable revisions](feature-specs/10-reconnect-checkpoints.spec.md) | M2 | R3, R4 | Planned |
| [11 Durable submission requests and status](feature-specs/11-submissions.spec.md) | M3 | R4, R7 | Planned |
| [12 Outbox delivery, worker leases and recovery](feature-specs/12-queue-recovery.spec.md) | M3 | R4, R7 | Planned |
| [13 Linux sandbox and supervisor](feature-specs/13-isolated-runner.spec.md) | M4 | R4, R7 | Planned |
| [14 Public and hidden grading](feature-specs/14-grading.spec.md) | M4 | R4, R7 | Planned |
| [15 Validate and publish custom assessments](feature-specs/15-assessment-publication.spec.md) | M4 | R1, R4 | Planned |
| [16 Run, submit and inspect results in the room](feature-specs/16-run-and-history.spec.md) | M4 | R3, R4 | Planned |
| [17 Private notes, timeline and revision comparison](feature-specs/17-notes-and-replay.spec.md) | M5 | R5 | Planned |
| [18 Structured rubric and final evaluation](feature-specs/18-manual-review.spec.md) | M5 | R5 | Planned |
| [19 Free-tier AI integration and evidence validation](feature-specs/19-copilot-service.spec.md) | M6 | R6 | Planned |
| [20 Job description to reviewed assessment](feature-specs/20-ai-assessment.spec.md) | M6 | R1, R6 | Planned |
| [21 Adaptive follow-ups and code explanations](feature-specs/21-live-copilot.spec.md) | M6 | R6 | Planned |
| [22 Evidence-linked draft notes and AI evaluation](feature-specs/22-ai-review.spec.md) | M6 | R5, R6 | Planned |
| [23 Access audit, retention and deletion](feature-specs/23-privacy-and-security.spec.md) | M7 | R2, R5, R6, R7 | Planned |
| [24 Live operations and tracing](feature-specs/24-observability.spec.md) | M7 | R7, R8 | Planned |
| [25 Fair scheduling, scaling and failure drills](feature-specs/25-scheduling-benchmarks.spec.md) | M7 | R7, R8 | Planned |
| [26 Reproducible deployment, backups and rollback](feature-specs/26-deployment.spec.md) | M8 | R2, R7, R8 | Planned |
| [27 Complete interview and release acceptance](feature-specs/27-release-verification.spec.md) | M8 | R1, R2, R3, R4, R5, R6, R7, R8 | Planned |

## How to update this tracker

Use Planned, In progress, Blocked or Verified. For an external dependency, record what could be verified independently and the exact missing check. Update the next link above and the status row after each unit. Keep a dated evidence entry with requirement IDs, actual checks, manual reproduction, paths, trade-offs, open issues and links to larger reports. Use a fresh isolated test namespace for destructive checks.

## Evidence log

| Date | Scope | Evidence | Next action |
| --- | --- | --- | --- |
| 11 Dec 2026 | Planning | Six shared context files, numbered implementation specs and engineering references | Implement 01. |
| 11 Dec 2026 | 01 Foundation · M0 · R7 | [Clean install, HTTP contracts and service failure drills](#01-foundation--11-dec-2026) passed locally. | Start [02](feature-specs/02-database.spec.md) on request with the migration ledger and role boundaries. |
| 11 Dec 2026 | 02 Database · M0 · R1, R2 | [Migration, seed, role grants and restore checks](#02-database--11-dec-2026) passed on disposable PostgreSQL. | Start [03](feature-specs/03-interface.spec.md) on request with the shared interface shell. |
| 11 Dec 2026 | 03 Interface · M0 · R2, R3 | [Browser, accessibility and outage checks](#03-interface--11-dec-2026) passed locally. | Start [04](feature-specs/04-authentication.spec.md) on request with session and authorization contracts. |
| 12 Dec 2026 | 04 Authentication · M1 · R2 | [Credential races, authorization and HTTPS browser checks](#04-authentication--12-dec-2026) passed on disposable PostgreSQL and Chromium. | Start [05](feature-specs/05-assessment-authoring.spec.md) on request with the owner session and ownership helpers. |
| 12 Dec 2026 | 05 Assessment authoring · M1 · R1 | [Draft editing, role boundaries, pagination and browser checks](#05-assessment-authoring--12-dec-2026) passed on disposable PostgreSQL and Chromium. | Start [06](feature-specs/06-interview-workspace.spec.md) on request with the owner-scoped published version listing. |

### 01 Foundation · 11 Dec 2026

- **Environment.** macOS arm64, Node 26.5.0, pnpm 11.11.0, Docker 29.6.1 and Compose 5.2.0. [Compose](../compose.yaml) pins PostgreSQL 17.12 and Redis 7.4.12 by digest. All published ports were loopback-only. [Bootstrap SQL](../docker/health.sql) creates the restricted probe login and disables password login for the administrator. Verified its role flags and the Redis process user.
- **Clean run.** The supplied folder had no Git metadata. Copied source to an empty directory without `node_modules`, `dist` or `.env`. Ran `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5 passed), `pnpm build`, `pnpm audit --prod` (no known vulnerabilities reported) and `pnpm verify:health` (1 passed). The [tests](../apps/api/test/health.test.ts) compare [shared schemas](../packages/contracts/src/index.ts) with OpenAPI, reject invalid configuration, check safe errors and exercise 20 overlapping requests against two stalled sockets. All returned 503 within one second, liveness stayed available and the sockets closed.
- **Real services.** The [verifier](../scripts/verify-health.ts) recorded live/ready 200/200 initially. With Redis stopped it recorded 200/503 (readiness 5 ms), then 200 on readiness after restart. With PostgreSQL stopped it recorded 200/503 (readiness 3 ms), then 200 on restoration. One API process served the entire drill and exited 0 on SIGTERM. No test credentials appeared in HTTP responses or API logs. Temporary volumes were removed. These are individual local observations. Scale targets remain unmeasured.
- **Manual reproduction.** Ran `docker compose up -d postgres redis` and `pnpm dev`. In a second terminal ran `curl -i http://localhost:3000/health/live` and `curl -i http://localhost:3000/health/ready`. Repeated the [stop/start loop](../README.md#try-an-outage) for each dependency. The same PID recovered both times. Ctrl+C logged `API stopped` and exited 0. The compiled API also returned 200 with generated local passwords and safe 503s with each deliberately incorrect password. Removed only the disposable stack with `docker compose down --volumes`.
- **Trade-off and limits.** [Readiness](../apps/api/src/readiness.ts) opens fresh connections per overlapping group, adding connection overhead while bounding work and avoiding stale retries. A 900 ms probe budget leaves room for the HTTP response. The [CI workflow](../.github/workflows/foundation.yml) was added and its checks ran locally. Hosted GitHub Actions was not run from this unversioned workspace. No deployment, interview features or load tests were attempted.

### 02 Database · 11 Dec 2026

- **Migration and seed.** Ran `docker compose up -d --wait postgres`, `pnpm db:migrate` twice, `pnpm db:seed` twice and `pnpm db:status` on disposable PostgreSQL 17.12. Status moved from 2 pending to `0 pending migrations, 2 applied` and `1 published seed, seed version 1`. Compared [001](../packages/db/migrations/001_baseline.sql) with the SQL baseline and matched all 23 tables, constraints, indexes and the public examples view. Repeated runs preserved IDs, timestamps, counts and unrelated rows. Tested refusal before migration and on a mismatched ledger checksum, then recovered with the original checksum.
- **Permissions and integrity.** `pnpm test:db` passed all 8 reported tests, including the suite and seven subtests. Authenticated as the migration role and each of the five runtime roles. The application projection matched OpenAPI Problem and omitted hidden values and reference source. The grader read 2 public and 4 hidden cases. Runtime roles could not rewrite the publication, and PostgreSQL rejected the fourth attempt, foreign revision, second final review and duplicate outcome. A concurrent duplicate request produced one insert and one uniqueness violation. Concurrent room edits received distinct sequence values and a failed duplicate event rolled its sequence increment back.
- **Restore and regression.** Ran `pg_dump`, `createdb`, `pg_restore --single-transaction --exit-on-error` and checked the restored seed row and both migration checksums before removing the disposable databases, containers, volumes and backup. The [README](../README.md#database) includes reproduction and recovery commands. `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5 passed), `pnpm build` and `pnpm verify:health` (1 passed) also passed.
- **Decisions and limits.** Local administration uses the container socket, a dedicated schema owner and passwordless-by-default runtime logins whose credentials can be provisioned separately. The advisory lock serializes migration and seed. The room-row lock serializes writes within a room. Added the database suite to CI. Hosted GitHub Actions was not run from this unversioned workspace. Verified the [seed image index](../packages/db/seed/manifest.json) in the registry, with sandbox execution checks pending Feature 13.

### 03 Interface · 11 Dec 2026

- **Local entry.** Ran `pnpm dev` and confirmed the printed `https://localhost:5173/` origin and the `/dev/ui` gallery. HTTPS `/health/live` returned 200 through Fastify. The local self-signed certificate covers localhost and 127.0.0.1. Ctrl+C stopped both development processes. The socket check confirmed the original path, origin and subprotocol survive the proxy using a disposable upstream.
- **Browser checks.** Installed Chromium with `pnpm --filter @trestel/web exec playwright install chromium`. `pnpm test:browser` passed all 9 tests after generating the three macOS arm64 screenshot baselines. Inspected rendered room views at 1440×900, 1024×768 and 390×844 and the workspace error state at desktop and phone widths. The suite checked real 200% Chromium tab zoom, keyboard order and skip focus, Escape and dialog focus return, pane resizing and persistence, reduced motion, unbroken IDs and 64 KiB output. Axe reported zero WCAG A/AA violations in the audited states. Separate browser contexts exercised interviewer and candidate previews.
- **Recovery and production.** Stopped and restarted the real Fastify process while the browser stayed open. Retry reported the outage and then recovery with the title intact. The suite also exercised error-boundary retry and a test 403. The production preview at `https://localhost:4173/dev/ui` showed Page not found and the built JavaScript omitted gallery fixtures.
- **Regression and scope.** `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5 passed), `pnpm build`, `pnpm test:db` (8 passed) and `pnpm verify:health` (1 passed) passed. The shell keeps one code region mounted across responsive layouts and stores only pane widths in device-local browser storage. Preview roles and interview data are synthetic. Live authentication and collaboration remain later features. Hosted CI was configured and has yet to run. Other platforms capture screenshots for review, with pixel comparison configured for the Apple Silicon macOS baselines.

### 04 Authentication · 12 Dec 2026

- **Credential and session checks.** `pnpm test:auth` passed the Node acceptance suite and all four Chromium cases. The [verifier](../scripts/verify-auth.ts) ran the actual issuer in a pseudo-terminal and exercised the app role on disposable PostgreSQL 17.12. Two concurrent exchanges returned 200 and 409 with one session hash stored. A failed session insert returned a safe 503 and rolled back consumption, so a retry succeeded. Verified rejection of reuse, expiry, forged role, disallowed origin, missing or stale CSRF, invalid media and oversized credentials. Verified cookie rotation, CLI revocation, session expiry, per-source 429 with Retry-After, operator denial, 404 for a foreign owner and absence of authentication secrets from API logs. [Migration 003](../packages/db/migrations/003_authentication.sql) limits the app role to credential consumption and session access.
- **Browser reproduction.** The isolated HTTPS run used `https://localhost:54499/sign-in`. It issued a synthetic credential with `pnpm auth:issue --role owner --alias Browser-owner-1440`, entered `/account`, refreshed, signed out while another tab was open, saw the reuse error, and signed in with a fresh credential. An operator went to `/ops` and saw Access denied at `/account`. Inspected Chromium captures at 1440×900 and 390×844 for the home link, sign-in, validation and reuse messages, both account views and denial. Keyboard, cookie flags, cross-tab state, no-store, spoofed forwarding headers and axe WCAG A/AA checks passed. The [local walkthrough](../README.md#sign-in) uses `https://localhost:5173/sign-in`.
- **Regression and cleanup.** `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5), `pnpm build`, `pnpm test:db` (8), `TRESTEL_API_PORT=53100 pnpm verify:health` (1) and `TRESTEL_API_PORT=53101 TRESTEL_WEB_PORT=53102 TRESTEL_PREVIEW_PORT=53103 pnpm test:browser` (9) passed. The regression runs used alternate loopback ports because the defaults were occupied. The verifier removed its disposable database and volume. Added the auth verifier to CI. Hosted CI and deployment verification remain open.
- **Decisions and limits.** The issuer reuses accounts by role and case-sensitive alias. The one-minute login budget lives in the single API process and resets on restart. The HTTPS proxy supplies the client address, and the per-session CSRF token is derived from the opaque cookie secret. Account pages use in-memory identity and receive server responses with `Cache-Control: no-store`. Actual room and socket authorization and workload measurements remain later checks.

### 05 Assessment authoring · 12 Dec 2026

- **HTTP and data checks.** `pnpm test:assessment` passed all seven Node test entries and four Chromium cases. The [Node verifier](../scripts/verify-assessments.ts) compared the shared authoring and version response schemas with OpenAPI, round-tripped every field, and confirmed legacy seed readability. A concurrent save produced one 200 and one 409 `stale_version`. Malformed JSON returned 422 with the stored draft intact. UTF-8 overflows returned 413. Signed library and version cursors paginated in descending order and rejected reuse across owners or assessments. Foreign drafts and foreign version listings returned 404. Candidate and operator access was denied. The actual seeded candidate projection returned two public examples and four hidden cases as a count. The application role could neither read published hidden fixtures nor update published versions.
- **Browser reproduction.** The verified HTTPS run used `https://localhost:56305/assessments`. Signed in as a synthetic owner, opened `/assessments/new` by keyboard, entered all fields, corrected malformed JSON, saved and reloaded `/assessments/<id>`. The candidate preview displayed injected HTML as text, public examples, constraints, starter and a hidden count. Private fixture values, reference source and rubric text stayed out of the preview. A second tab preserved its stale title through 409, copied it and reloaded the winning edit. Verified the 26th library item through Load more, and searched the loaded rows. Inspected the account entry, empty and populated library, editor, preview, invalid input, conflict, version history and foreign-draft states at 1440×900 and 390×844 and the preview at 1024×768. Axe WCAG A/AA and keyboard checks passed. The [local walkthrough](../README.md#author-an-assessment) uses `https://localhost:5173/assessments`.
- **Regression and cleanup.** `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (5), `pnpm build`, `pnpm test:db` (8), `pnpm test:auth` (4 Node test entries and 4 Chromium cases), `TRESTEL_API_PORT=53100 pnpm verify:health` (1) and `TRESTEL_API_PORT=53101 TRESTEL_WEB_PORT=53102 TRESTEL_PREVIEW_PORT=53103 pnpm test:browser` (9) passed. The verifiers removed their disposable PostgreSQL containers and volumes. Hosted CI and deployment verification remain open.
- **Decisions and limits.** The [contract](../docs/engineering/openapi.json) adds optional constraints and last-saved timestamps. [Migration 004](../packages/db/migrations/004_assessment_authoring.sql) adds authoring and version metadata grants and a version history index. Draft saves normalize fixture strings into JSONB, which can change formatting while preserving numeric precision. The page budget can return fewer drafts and cursor signatures reset when the API restarts. Custom validation and publication remain scheduled for [15](feature-specs/15-assessment-publication.spec.md).

## Release criteria

The first full workflow includes a real reference validation, publication, private invitation, two-browser live edit, isolated submission, recovery, replay, human rubric and consented AI draft. Verify the opt-out path as well. Report measured scale separately from functional acceptance. Use the [final checklist](feature-specs/27-release-verification.spec.md) for a clean installation.
