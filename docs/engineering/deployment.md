# Operating Trestel on existing hardware

The deployment target is a complete, private installation with recurring service spend of ₹0. The steps below specify what the implementation must deliver. Each feature handoff records the commands that actually worked.

## Topology

| Location | Services | Access |
| --- | --- | --- |
| Application host | HTTPS gateway, web, API, collaboration, outbox relay, trusted grader, copilot | Only the gateway accepts browser traffic on the trusted network. Route /v1 and the socket upgrade on one origin. |
| Private service network | PostgreSQL, Redis, local metrics collector and dashboard | Service-specific accounts and private ports. Serve operator views through authenticated routes. |
| Dedicated Linux VM or separate Linux machine | Runner supervisor, approved runtime and temporary sandboxes | Allow only the grader over mutual TLS. Disable personal directory shares. Block sandbox egress and host tokens. |
| Free inference service | Explicitly requested, consented assistance | Outbound requests from the copilot only. Configure Groq Free server-side. Provide a local manual path on outage. |

On a Mac, provision an isolated Linux VM using a compatible free virtualization tool and the host’s CPU architecture. Verify guest kernel, cgroup support and the actual gVisor runtime before accepting runs. Cap VM memory and worker concurrency to preserve host responsiveness. Reserve resources for the browser, database and gateway. Record effective capacity. A separate VM on one machine shares that machine’s failure domain. [gVisor installation requirements](https://gvisor.dev/docs/user_guide/install/).

## Install and operate

1. Pin compatible Node, pnpm, database, Redis, runtime and image versions. Generate a sanitized environment example with web origin, database and queue endpoints, session secrets, private runner address, certificate paths, AI mode, model, caps and retention. Generate unique local secrets and exclude them from source control. Use an unprivileged account per service.
2. Provision a private DNS name or hostname accessible to both participants. Issue certificates from a locally trusted CA and install its public trust certificate on test devices. Verify HTTPS and WebSocket origin checks. Keep the CA private key outside application containers. A remote interview needs a mutually reachable trusted network or private VPN.
3. Start stores, migrate once, create the initial owner and seed the reference task. Verify the private supervisor with a bounded known fixture. Start consumers, gateway and web. Verify readiness, login, invitation, room entry and an actual run. Record versions and startup output without secrets.
4. Keep the host powered and reachable during interviews. Use persistent data volumes, bounded logs and explicit service restarts. Drain queued work and leases before planned shutdown. Close new admission first. On restart reconcile tasks and recover rooms from committed history. Verify recovery from a second device.
5. Keep provider billing disabled and use local storage for snapshots. Rate limits degrade to manual review. The plan assumes existing hardware, electricity and connectivity. Continuous external reachability depends on host uptime and network policy.

## CI, release and rollback

Run frozen install, lint, type checks, schema checks, unit tests, disposable database and Redis integration, browser accessibility and a build from a clean checkout. Use the same commands locally when hosted CI minutes are unavailable. Use private test infrastructure for runner tests and isolate untrusted changes from deploy credentials. Build immutable images, verify digests, back up data and rehearse changes on disposable volumes. Apply backward-compatible migrations before rolling services. Smoke-test both roles, WSS, a real case and private review before switching traffic. Drain old workers.

If startup, isolation or smoke checks fail, stop admission and route back to the last compatible version. Restore a verified backup into fresh storage if a migration cannot be reversed safely. Reapply the deletion ledger before opening access. Revoke old sessions and rotate affected keys. Reconcile outstanding work by database state. Record actual restore time and the age of restored data. Keep encrypted daily backups on a second existing volume when available, expire after seven days by default and rehearse restoration. Disclose the configured retention and backup limits before real interviews.

## Reproducible benchmarks

- Use a disposable deployment, a fixed seed, measured host resources and a versioned workload. Smoke-test two rooms and 20 jobs. For a full run use 50 rooms with two independent browser contexts per room and a burst of 1,000 distinct jobs. Generate a tagged edit every two seconds per room, alternate senders and request an interactive run every 30 seconds per room. Use deterministic passing, wrong-answer and timeout fixtures in a documented mix.
- Warm up for two minutes, sample the next two minutes, inject the burst, wait for drain and collect two minutes of recovery. Repeat three times for FIFO and weighted scheduling at 1, 2, 4 and 8 consumers as supported. In a separate run pause batch consumers, enqueue 1,000 jobs, verify the actual waiting count and then resume. Limit load injection to a local harness and bound backlog, time and disk.
- Use a single monotonic harness clock to timestamp a tagged action and observe the remote rendered text in another context. Report harness overhead and missing observations. Target p95 below 250 ms. Measure HTTP request start through the durable 202 response separately, targeting p95 below 150 ms. Report latency percentiles, losses, rejections and sample counts by phase.
- Interrupt an active consumer during a separate run. Record lease expiry, replacement claim and final result. Reconcile accepted jobs, terminal states, late attempts and orphan inventory. Target zero duplicate final results and zero orphans after cleanup. Compare throughput, oldest batch wait, live queue delay and peak memory to the baseline. Store raw samples, environment, script revision and a chart showing edit latency beside queue depth. Report overload and any untested configurations explicitly.
