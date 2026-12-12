# Threat model and verification

Protect source, private notes, hidden fixtures, roles, availability and the integrity of evaluation. Assume any browser, program, pasted description or generated answer can carry hostile content. The API, grader and isolated runner have distinct authorities. Only the supervisor controls the sandbox runtime. Use [the service protocol](system.md) and [data ownership rules](database.md).

## Threats and required evidence

| Entry point | Failure to prevent | Control and proof |
| --- | --- | --- |
| Credentials and links | Replay, leakage, unauthorized entry | Hash random secrets, expire and consume atomically. Race two exchanges, inspect logs and browser history, and verify logout invalidates sockets. |
| HTTP and WebSocket | Forged actor, unauthorized room, cross-origin write | Exact origin, protected cookie, mutation CSRF, message-level authorization and bounded inputs. Exercise foreign IDs at every nested route and repeat after revocation. |
| Editor and replay | Oversized state, malicious updates, forged event history | Validate one Y.Text root off the hot path, cap input and output, derive actor and sequence on server. Reconstruct after duplicates, slow peers and corrupted snapshots. |
| Candidate program | Host access, resource exhaustion, persistent files | Dedicated isolated Linux environment with explicit runtime checks and independent termination. Record effective controls before the first run and after each upgrade. |
| Hidden grader | Exfiltration through logs, output, timing or errors | Send one input per fresh sandbox. Keep expected values with grader. Suppress private output and timing. Use unique private canaries and inspect every client, queue and log projection. Throttle repeated submissions. Aggregate results still reveal limited information. |
| Worker and queue | Double grading, forged result, orphaned processes | mTLS identities, opaque dispatch IDs, current-attempt checks and sweeper. Simulate duplicate delivery, loss of heartbeat and a late write. |
| Copilot | Prompt injection, private leakage or unsupported evaluation | Minimize the evidence packet, disable tools, check consent twice and validate citations against the selected room. Test misleading comments, missing evidence, foreign references and rejected actions. |
| Logs, backups and browser storage | Retained credentials or released private notes | Redact at source, disable private caching, use scoped access, encrypted backups and deletion receipts. Inspect restored data and cross-account navigation. |

## Starting isolation policy

Use a dedicated Linux VM without shared home directories, host clipboard integration, inherited credentials or writable host paths. Authenticate its private service separately. Restrict ingress to the grader and keep candidate networking disabled. Require an approved gVisor runtime and digest-pinned image. Run each case as an unprivileged identity, with read-only root, all capabilities dropped, no new privileges and a compatible restricted system-call policy. The supervisor must reject unverified isolation, including fallback to the normal container runtime.

| Resource | Limit and test |
| --- | --- |
| CPU and time | 0.5 core per case, two seconds after launch and 30 seconds per attempt including setup. A fixed looping fixture times out. Record watchdog delay and check a following case. |
| Memory and tasks | 256 MiB with no extra swap and 32 processes. Use bounded diagnostic fixtures and inspect actual cgroup counters. Distinguish memory exhaustion from service errors. |
| Disk and output | 16 MiB scratch, 64 KiB combined output, 64 KiB UTF-8 source and at most 12 cases. Check truncation, cleanup and absence of files across cases. |
| Connectivity | A controlled test endpoint observes zero connections. Verify the program cannot read a test-host marker or access runtime control paths. |
| Lifecycle | Stop the grader and then the supervisor in separate trials. Probe sandbox inventory after the sweeper deadline. Expect zero orphan instances and a healthy adjacent room. |

## Access and response

The owner reads only owned content, the guest reads shared data only within its room and the operator reads aggregate metrics. Verify each with two rooms and one unauthorized identity. Start with 10 interactive requests per room per minute, two outstanding per room and five unsuccessful redemptions per minute per source. Bound raw sockets separately. Return 429 and a retry interval. Keep synthetic load credentials restricted to a disposable deployment.

On suspected exposure, stop new executions, revoke affected sessions and service keys, quarantine the runner, preserve redacted audit IDs and verify a known-good rebuild before re-enabling. Reconcile pending jobs under fresh leases. Test the restore and deletion procedure in [deployment](deployment.md). Track residual risks including host compromise, aggregate test probing and provider retention.

Technical references include [gVisor security model](https://gvisor.dev/docs/architecture_guide/security/), [Docker limits](https://docs.docker.com/engine/containers/resource_constraints/), [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
