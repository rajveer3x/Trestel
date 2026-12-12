# System boundaries and execution protocol

The first deployment runs one collaboration service and multiple execution consumers. Keep the control plane and the untrusted execution host in separate operating-system environments. A dedicated Linux VM on existing hardware satisfies the local topology. See [deployment](deployment.md) for network policy and [schema](database.md) for transaction ordering.

```mermaid
flowchart TB
 subgraph Clients
 O[Owner browser]
 C[Candidate browser]
 end
 O & C -->|HTTPS and WSS| Edge[TLS reverse proxy]
 subgraph Control
 Edge --> API[Fastify]
 Edge --> Room[Room gateway]
 API & Room --> DB[(PostgreSQL)]
 DB --> Relay[Outbox relay]
 Relay --> Redis[(Redis queues)]
 Redis --> Worker[Trusted grader]
 Redis --> Copilot[Copilot worker]
 Worker & Copilot --> DB
 DB -->|Committed events| Room
 end
 subgraph RunnerHost
 Supervisor[Runner supervisor] --> Jail[One gVisor sandbox per case]
 end
 Worker -->|Private mTLS| Supervisor
 Copilot -->|Minimized evidence| Model[Model provider]
 API & Room & Worker & Supervisor -->|Redacted metrics| Ops[Private dashboard]
```

## Editor and reconnect

Use a room-scoped WSS connection at `/v1/rooms/{roomId}/socket` with subprotocol `trestel.v1`. Require the cookie, exact Origin and membership before upgrade. Each frame is a JSON object with type, requestId (UUID) and data. Reject unknown keys. Base64 encodes binary fields. Limit edit messages to 96 KiB on the wire and 64 KiB decoded. Use 128 KiB maximum JSON frames for clients, chunk larger server snapshots into bounded ordered parts and cap reassembly at 2 MiB. Rate-limit presence separately and never persist it.

| Type and direction | Data fields | Behavior |
| --- | --- | --- |
| sync, client | stateVectorBase64, afterSeq | Validate the vector and return missing updates with the current sequence. |
| state, server | updateBase64, throughSeq, part, parts | Parts are numbered from 1 and share requestId. Discard an incomplete set after 5 seconds and resync. |
| edit, client | updateBase64 | Apply to a bounded copy, require the single text root and allowed length, commit bytes before ack. |
| ack, server | seq, eventId | Correlate with requestId. Replay the same ack for a repeated client edit ID. |
| event, server | One Event from [HTTP](openapi.json) | Project by role, dispatch in commit order and refetch the status resource for results. |
| presence, both | anchor, head | Nonnegative character positions, clamped to document length. Derive actor on server. Drop stale frames. |
| checkpoint, client | sha256 | Hash UTF-8 bytes with LF line endings. Reject if the authoritative digest differs. |
| checkpointed, server | revisionId, seq, sha256 | Submit this ID only after comparing the digest again. |
| error, server | code, traceId, retryable | Codes include invalid_frame, stale_checkpoint, closed, rate_limited and unavailable. |

Use an indexed (room, actor, client request ID) deduplication key on edit events. Close unauthorized sockets with 1008 and oversized frames with 1009. Recheck session revocation on each write and every 30 seconds while idle. Ping at 20 seconds, consider the peer offline after 45 seconds of silence. Retry with jitter up to 15 seconds. Keep unsent edits in memory and warn before navigation. Disable Run until sync and local acknowledgments complete. When the room ends, offer a local copy, reject uploads and make the editor read-only.

```mermaid
sequenceDiagram
 participant C as Candidate
 participant G as Gateway
 participant DB as PostgreSQL
 participant I as Interviewer
 C->>G: edit with request ID
 G->>DB: Lock live room and append update
 DB-->>G: Commit seq 41
 G-->>C: ack 41
 G-->>I: shared event 41
 C->>G: checkpoint with digest
 alt Concurrent edit changed server text
 G-->>C: stale_checkpoint
 else Match
 G->>DB: Append checkpoint and immutable revision
 G-->>C: revision ID and digest
 end
 I->>G: Reconnect with vector and cursor
 G-->>I: Missing changes and authorized events
```

The initial snapshot is at Start. The single Yjs text root is named `code`. Capture every 100 accepted edits and at End. Snapshot digests cover the UTF-8 text with LF line endings. End uses the latest snapshot and later accepted edits under the same room lock used for edits. If a missing update breaks reconstruction, stop playback at the last valid digest and label the gap. Do not fabricate a continuous history. Bound outbound buffers to 1 MiB per peer, drop presence first and force slow clients to resynchronize if still over capacity.

## Submission and worker loss

```mermaid
sequenceDiagram
 participant B as Browser
 participant A as API
 participant D as PostgreSQL
 participant Q as Relay and queue
 participant W as Grader
 participant S as Isolated host
 B->>A: POST revision ID, mode and key
 A->>D: Commit submission, event and dispatch
 A-->>B: 202 and status URL
 D-->>Q: Pending outbox ID
 Q->>W: Deliver submission ID
 W->>D: Claim attempt A and lease
 W->>S: Run single case
 alt Lease lost
 Q->>W: Redeliver to replacement
 W->>D: Expire A and claim B
 W->>S: Run fresh cases for B
 S-->>W: B results
 W->>D: Commit B outcome
 S-->>W: Late A response
 W->>D: Reject A as stale
 else Lease valid
 S-->>W: Bounded output and usage
 W->>D: Commit A outcome and result event
 end
 B->>A: Retrieve authorized result
 A-->>B: Verdict tied to original revision
```

```mermaid
stateDiagram-v2
 [*] --> accepted
 accepted --> queued
 accepted --> running : early claim
 queued --> running
 running --> queued : retryable loss
 running --> finished : candidate verdict
 running --> failed : budget exhausted
 accepted --> cancelled
 queued --> cancelled
 running --> cancelled
 finished --> [*]
 failed --> [*]
 cancelled --> [*]
```

Use a 15-second database lease renewed every 5 seconds. The worker must remain able to renew while waiting on the supervisor. Fence late writes by attempt ID and lease expiry. Reconcile every 5 seconds. Back off 1 then 2 seconds plus up to 250 ms jitter. A claim consumes one of three database attempts regardless of queue redeliveries. On redispatch use a fresh dispatch UUID as BullMQ job ID and re-use that UUID when retrying the same publication. Coalesce pending dispatches per submission under a lock. Do not let queue retention suppress a replacement attempt. Terminal jobs acknowledge duplicate deliveries without executing again.

Separate live and batch queues. One worker takes at most four live starts before serving a waiting batch item. With several workers, reserve one slot for live requests. On other slots use the same weighted rule. Use a small dispatcher that claims free capacity before placing work in a ready queue. Queue keys and classes are server-owned. Sample oldest wait per class and tune using the benchmark.

## Private runner protocol

Only the grader has a client certificate. POST `/internal/v1/cases` carries attemptId, caseId, approved imageDigest, policyId, sourceBase64, stdinBase64 and deadline. Validate the byte and image allowlists again on the supervisor. Never send expected answers, environment variables, arbitrary mounts or shell arguments. A successful 200 returns caseId, reason, stdoutBase64, stderrBase64, wallMs, cpuMs and peakBytes. The reason is exited, timeout, oom, output_limit or runtime_error. Invalid input is 400, unauthorized identity is 403, a duplicate active case is 409, and isolation failure is 503. DELETE `/internal/v1/attempts/{id}` terminates all scoped sandboxes and returns 204 even if already absent.

Count a two-second per-case deadline from process launch. Also bound total attempt time including setup to 30 seconds and reject host setup failures as infrastructure failures. Run public cases first. Compare outside the sandbox. If public execution hits a resource limit stop early and leave hidden grading unreported. Otherwise aggregate hidden results without returning output or detailed timings. Test-case validation uses the same supervisor with trusted orchestration and untrusted reference source.

Reference material includes [Yjs updates](https://docs.yjs.dev/api/document-updates), [BullMQ stalled jobs](https://docs.bullmq.io/guide/jobs/stalled) and [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).
