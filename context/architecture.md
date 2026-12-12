# Trestel architecture

Proposed design, pending implementation. Requirements are in [project overview](project-overview.md). Track changes in [progress](progress-tracker.md).

## Deployment boundaries

```mermaid
flowchart LR
  Browser[Two web clients] -->|HTTPS| API[Fastify API]
  Browser <-->|WSS| Room[Room service]
  Room --> DB[(PostgreSQL)]
  API --> DB
  DB --> Relay[Outbox relay]
  Relay --> Q[(Redis and BullMQ)]
  Q --> Agent[Execution coordinator]
  Agent -->|Narrow job request| Host[Dedicated Linux runner]
  Host --> Box[Disposable gVisor sandbox]
  Agent -->|Fenced result| DB
  DB -->|Room events| Room
  Q --> AI[Copilot worker]
  AI -->|Redacted evidence| LLM[Model provider]
  AI --> DB
```

- **Web.** React, TypeScript, Monaco, y-monaco and Yjs. Show server-backed submission state separately from local editor state.
- **API.** Node.js and Fastify. Own authentication, authorization, assessment versions, room lifecycle, submissions and reviews. No candidate execution, runtime socket, host mounts or runner credentials. Separate processes for the outbox relay, collaboration and workers. Start with one collaboration instance.
- **Data.** PostgreSQL is the proposed primary store for relationships, uniqueness constraints, atomic writes and ordered history. Redis handles queues and ephemeral notifications. Store source and snapshots in PostgreSQL initially. Keep storage local within the ₹0 plan.
- **Workers.** BullMQ execution consumers claim attempts and call a narrow runner service over an authenticated private channel. Use a separate Linux VM or machine for execution. Only the local runner supervisor controls the sandbox runtime. AI jobs have their own queue, credentials and concurrency cap.
- **Operations.** OpenTelemetry trace context crosses enqueue and attempt boundaries. Prometheus and Grafana expose aggregate measurements. The protected dashboard excludes source and personal data.

## Durable model

The [physical schema](../docs/engineering/schema.sql) and [HTTP contract](../docs/engineering/openapi.json) define exact field names. Use UUIDs, UTC timestamps, foreign keys and explicit ownership checks. Allocate each room sequence under a short room-row lock in the same transaction as the durable change. Avoid network calls in transactions.

| Entity | Essential fields and constraints |
| --- | --- |
| users, sessions | Owner identity, hashed session secret, expiry, revoked_at. Invite redemption can create a guest session. |
| assessments, assessment_versions | owner_id, version, prompt, starter, language, rubric, limits, image_digest. The version ID identifies the fixture set. Unique assessment and version. Published versions immutable. |
| test_cases | version_id, ordinal, visibility, input, expected. Restricted grader projection. Separate public example projection. |
| rooms, participants, invites | owner_id, version_id, state, next_seq, ends_at. Unique room and participant role. Hash tokens and redeem once atomically before expiry. |
| room_events, snapshots | Unique room and seq, server_time, actor_id, type, payload, visibility. Store Yjs update bytes and periodic snapshots with base sequence and digest. |
| revisions | room_id, seq, source, sha256, version_id. Resolve language from the pinned version. Immutable server materialization. |
| submissions, attempts | revision_id, actor_id, mode, request_hash, request_key, state, active_attempt_id. Read the verdict from outcomes. Unique actor, room and key. Attempts record lease, timestamps, metrics and failure class. |
| outbox, outcomes | Durable dispatch with a unique outbox ID. At most one outcome per submission_id. Publish result event and outcome atomically. |
| notes, ai_drafts, reviews | Owner-only evidence IDs, rubric version, prompt/model version, status and reviewer history. Unique final review per room with optimistic edit version. |

## HTTP surface

Use /v1, cookie sessions, CSRF protection for mutations, same-origin restrictions and schema validation. Check identity, room membership, resource ownership and state on each operation. Reject unknown fields. Use 401 for missing identity, 404 for inaccessible objects, 409 for stale state or key conflict, 413 for oversized input and 429 with Retry-After for limits. Errors include code, safe message and traceId.

| Method and resource | Contract |
| --- | --- |
| POST /assessments and POST /assessments/{id}/publish | Owner saves a draft, validates fixtures and freezes a version. |
| POST /rooms and POST /rooms/{id}/invites | Owner selects a version and issues a short-lived single-use guest link. Reissue invalidates the previous token. |
| POST /invites/redeem | Send token in body. Atomically exchange for a room-scoped HttpOnly, Secure session. Remove the link fragment from browser history. |
| POST /rooms/{id}/start or /end | Owner moves lobby to live or live to ended. Repeating a transition to the current state is safe. |
| POST /rooms/{id}/submissions | Use Idempotency-Key and send revisionId plus mode run or submit. Return 202 with submissionId, revisionId, state and status URL. Candidate alone may submit. |
| GET /submissions/{id} and GET /rooms/{id}/submissions | Return role-filtered verdicts and cursor-paginated history. Never return hidden case output, input or expected values. |
| GET /rooms/{id}/events?after={seq} | Owner replay or filtered recovery feed. Return a server cursor even across private gaps. |
| POST /rooms/{id}/notes and PUT /rooms/{id}/review | Owner-only evidence references, version checks and explicit finalization. |
| POST /assessments/{id}/blueprint and POST /rooms/{id}/suggestions | Return a private async draft ID. Support follow-up, explanation and rubric summary. Poll the corresponding draft resource. |

## Editing, checkpoints and replay

Authenticate the WSS upgrade, allowlist origins, enforce a message budget and authorize each message. Bind one shared text document to a room. Keep ephemeral cursor presence, private notes and verdicts outside the candidate-controlled document. Validate bounded Yjs updates in a resource-limited process and reject unexpected roots or oversized state. Commit allowed updates before acknowledging or broadcasting. Clients exchange state vectors on reconnect. Queue local edits in memory while disconnected, disable execution and warn before leaving.

A checkpoint request follows pending edits on the same connection. The server returns a revision ID, sequence and hash. Compare the hash with the editor text captured on click. If a peer change raced the request, ask for a fresh checkpoint. Submit only that acknowledged revision. Append timestamped submission events and include revision IDs on results. Persist a snapshot every 100 accepted updates and at close. Seek using the latest snapshot at or before the requested sequence, then apply subsequent edits through that sequence. Verify reconstruction against checkpoint hashes. Later events stay invisible until playback reaches them.

## Dispatch and fault recovery

1. Check access and resolve matching retries first. For new work verify open room, acknowledged revision, actor, rate budget and request key. Commit submission, room event and outbox row together. Matching retries return the original ID. A reused key with a different body returns 409.
2. Use a stable outbox UUID for each publication. A replacement attempt receives a fresh dispatch UUID. Reconcile overdue nonterminal submissions after queue loss. Redis delivery may repeat. The database decides whether an attempt may claim a job.
3. Use accepted → queued → running → finished. Cancellation and infrastructure exhaustion are terminal alternatives. A worker may claim an accepted row if delivery wins the race with queued bookkeeping. Guard every transition against regression.
4. Lease an attempt with a new ID. Renew during execution. Expired attempts lose write authority. A replacement may retry infrastructure errors twice with exponential backoff and jitter. Never retry a user verdict. Send exhausted jobs to a restricted failure queue.
5. Commit a result only for the current attempt on a nonterminal row. One transaction inserts the unique outcome, marks finished and appends the result event. Publish after commit. Polling recovers missed pushes.
6. Reserve capacity for interactive runs. With one worker use weighted selection, at most four interactive starts before a waiting batch job. With multiple workers reserve one interactive slot and let the others use weighted selection. Throttle per room and measure starvation under sustained traffic.

## Runner contract and limits

An allowlisted runtime digest, server-chosen limits, source bytes and one JSON stdin case cross the runner boundary. A trusted external grader compares bounded stdout with expected JSON. Use a fresh sandbox per case. Candidate code necessarily sees that case’s input. Keep expected answers, other fixtures, credentials, network access, host paths and runtime controls outside. Suppress all hidden stdout, stderr, per-case timings and detailed errors. Publish only aggregate hidden counts and a coarse verdict. Limit repeated probes.

Proposed starting limits per case are 0.5 CPU core, 256 MiB memory with no extra swap, 32 processes, 16 MiB scratch, 64 KiB combined output and 2 seconds wall time. Cap source at 64 KiB, cases at 12 and execution per submission at 30 seconds excluding queue wait. Benchmark startup overhead. Pin images, use gVisor on dedicated Linux runners, a non-root user, read-only root, no added capabilities, no new privileges and a restricted syscall profile. Refuse jobs when isolation controls are unavailable. A separate watchdog kills the entire sandbox and a sweeper removes orphans. Keep the API environment free of any fallback executor.

## Copilot and retention

Send only authorized, minimized evidence to a tool-free model. Treat all inputs as untrusted data. Exclude identity, tokens and hidden fixtures. Validate structured output, evidence ownership, chronology and provenance. Require human review, allow abstention and preserve manual workflows. Apply the disclosed seven-day room retention default, including artifacts and drafts. Revoke access immediately on deletion and track physical cleanup separately. Verify consent, retention and provider settings in the release checks.

## Technical references

[Yjs updates](https://docs.yjs.dev/api/document-updates), [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html), [BullMQ retries](https://docs.bullmq.io/patterns/idempotent-jobs), [gVisor security model](https://gvisor.dev/docs/architecture_guide/security/), [Docker limits](https://docs.docker.com/engine/containers/resource_constraints/) and [WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).

## Contract navigation

Use the [protocol guide](../docs/engineering/system.md) for socket and runner messages, [data design](../docs/engineering/database.md) for transactions, [API guide](../docs/engineering/api.md) for role projections, [threat model](../docs/engineering/security.md) for verification and [deployment guide](../docs/engineering/deployment.md) for the ₹0 topology. Keep the API and editor processes isolated from runtime privileges.
