# Trestel project overview

Trestel is a live technical interview platform. The candidate and interviewer edit the same program, run a saved revision on an isolated worker and review how the solution changed. The interviewer can inspect the evidence behind each AI observation and decides what enters the final rubric.

Trestel is a complete technical interview application in the specification stage. The [project specification](../docs/Trestel-Project-Specification.docx) is a planning snapshot. Use these six files for day-to-day work. Check [progress](progress-tracker.md) before treating any capability as implemented.

## People and permissions

| Person | Can do | Cannot access |
| --- | --- | --- |
| Interviewer who owns the room | Prepare and publish a challenge, issue or revoke an invite, edit, run public examples, take private notes, end and review | Another owner’s rooms, worker controls |
| Invited candidate | Redeem one invite, edit in the live room, run examples, submit for full grading, inspect shared results | Hidden fixtures, private notes, rubric, model responses, operator endpoints |
| Operator | Inspect aggregate metrics and run synthetic tests in a controlled deployment | Candidate source, notes, identities and raw test data through the dashboard |

Start with one owner and one candidate per room. Use synthetic records in tests and recordings. Support real owner and candidate accounts through provisioned sign-in and room-specific invitations. The first language is JavaScript on a pinned Node.js runtime. TypeScript is the application language.

## Product commitments

| ID | User outcome | Acceptance example |
| --- | --- | --- |
| R1 | Prepare an assessment | An owner can edit a manual or AI-generated draft, validate examples and publish a fixed version. Editing a new draft leaves existing rooms unchanged. |
| R2 | Enter a private room | Redeeming a single-use token creates a room-scoped session. A second redemption or a direct request to a different room fails. |
| R3 | Collaborate | Two browsers can edit simultaneously. After a temporary disconnect they converge without losing acknowledged edits. The UI identifies unsynced changes. |
| R4 | Execute a revision | Run checks public examples. Submit also evaluates private cases. The result identifies its exact revision even if the editor changed during execution. |
| R5 | Review the session | An owner can replay edits, compare two revisions, see results and jump from a note to the relevant events. Closing the room blocks further edits. |
| R6 | Review AI assistance | A private follow-up is suggested from observed work. Each draft observation cites accessible evidence or flags a gap. The interviewer can edit, accept or dismiss it. |
| R7 | Preserve service under pressure | A queue burst, stalled worker and model outage leave the editor usable. A retried job yields at most one authoritative outcome. |
| R8 | Measure and explain | A repeatable run reports latency distributions, queue wait, throughput, recovery, failures and resource use with the environment recorded. |

## Order of delivery

1. **Working interview.** Use a seeded question, secure invite, two-browser editor, immutable revisions and a real isolated runner with public and hidden cases. Provide history and a manual rubric.
2. **Reviewable evidence.** Add replay, diff links, a private copilot, human approval and the preparation flow. Manual interviewing still works without an AI key.
3. **Operational release.** Verify scheduling, recovery, access control, consent, backups, benchmarks, installation and a full interview from a clean setup.
4. **Later experiments.** Consider a debugging exercise with a small broken repository, additional runtimes or multiple collaboration servers after proving the first path.

Exclude automatic hiring decisions, ranking, proctoring, voice/video recording, payments, enterprise administration and public anonymous execution from the first release.

## Reference interview

Ask the candidate to return the first index of a target in a sorted integer array, or -1 if absent. Use a JSON object with keys values and target, and require one JSON integer on stdout. Publish the zero-based indexing convention, duplicates, empty arrays and the input bound of 100,000 elements. Examples include [1,2,2,4] with 2 giving 1 and [1,3] with 2 giving -1. An implementation that keeps assigning the lower bound to the same midpoint can time out. A corrected version gives the interviewer a concrete opportunity to ask why each iteration makes progress.

The rubric covers correctness, reasoning about termination, complexity and testing. Each dimension can be unobserved, emerging, demonstrated or strong. The interviewer supplies the rating and supporting evidence. Lack of evidence stays unobserved. No total score or hiring recommendation is computed.

## Proof to collect

Queue 1,000 distinct jobs while 50 rooms with 100 clients exchange edits. Target p95 remote edit visibility under 250 ms and p95 submission acknowledgment under 150 ms. Compare 1, 2, 4 and 8 workers on disclosed hardware. Report observed failures, timeouts and duplicate outcomes. Verify the API has no execution capability. These are design goals. Measurements belong in [progress](progress-tracker.md) only once supported by artifacts.

## Working references

[Architecture](architecture.md) defines contracts and failure handling. [UI](ui-context.md) defines screens and states. [Code standards](code-standards.md) define checks. [AI workflow](ai-workflow-rules.md) governs implementation sessions.

## Delivery agreement

Follow the [27 numbered features](progress-tracker.md) in sequence, starting with [01 Foundation](feature-specs/01-foundation.spec.md). The [engineering references](../docs/engineering/README.md) support each unit. The current product scope and numbered specs replace earlier milestone ordering in the planning document.

Use existing hardware, an isolated Linux runner environment and a privately reachable web installation. Keep required service fees at ₹0. Groq Free is the initial copilot option. Verify a real model response for the integrated path and a complete manual interview with permission declined. The final release check covers both roles, persistence, recovery, human review, security and deployment.
