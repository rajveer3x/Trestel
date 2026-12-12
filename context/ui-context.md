# Trestel interface and flows

Use [product requirements](project-overview.md) for scope and [architecture](architecture.md) for the authority behind each state. Design for a two-person interview where both people can tell which program ran.

## Screen map

| Route | Primary action | Key states |
| --- | --- | --- |
| /sign-in | Redeem an owner or operator credential | Entry, submitting, expired, signed in |
| /assessments | Choose a draft or publication | Library, empty, paginated, access denied |
| /assessments/:id | Edit, preview, validate and publish | Unsaved, conflict, validating, published |
| /interviews | Create interview or resume one | First visit, upcoming, live, ended, review pending, finalized |
| /assessments/new | Draft from a job description or start manually | Generating, editable, invalid example, ready to publish, published |
| /join | Exchange the invitation and enter the lobby | Expired, used, revoked, waiting, ready, room closed |
| /rooms/:roomId | Edit, run, submit and inspect history | Connecting, synced, unsynced, reconnecting, read-only, ended |
| /rooms/:roomId/review | Replay, compare evidence and finalize rubric | Loading, partial evidence, draft, conflicting update, finalized |
| /ops | Inspect synthetic workload and service health | Baseline, burst, degraded, recovering, stale telemetry |

Route guards improve navigation. Server checks decide access. Candidate views must never receive private content in HTML, query responses, shared state, socket messages or telemetry.

## Prepare and invite

An owner picks a seeded challenge or pastes a job description with a duration and target level. The preparation view shows skills, minutes, one proposed task, examples, constraints, tests and rubric anchors. Require an explicit publish action after validation. Explain conflicts such as minutes exceeding the session or examples disagreeing with the reference implementation. Keep an editable draft on provider failure. Generate a single-use link, mask it after copy and provide revoke and reissue actions.

The lobby displays names or pseudonyms, runtime, duration, recording scope and connection status. Disclose code history and optional AI processing before entry. Allow a manual interview when AI is declined. The owner starts the session. The candidate sees a clear recovery action for an invalid link.

## Live room

Desktop starts with a resizable 26% problem pane, 50% editor and 24% results pane. The top bar shows room state, participant presence, elapsed time and sync state. Keep Run examples beside Submit solution. Only the candidate sees Submit. Give the owner a separate confirmed End interview action.

- **Problem.** Show the input and output contract, examples, constraints, runtime and resource limits. Hidden cases appear as a count.
- **Editor.** Use Monaco with visible peer cursors, meaningful names, local undo and a keyboard-accessible escape from the editor. Announce reconnection without stealing focus. Disable execution while the checkpoint is unsynced.
- **Results.** Label every result with its revision and time. Show public expected and actual values as escaped text. Separate queue wait from runtime. Hidden failures show aggregate counts only. Earlier results get a View submitted code link if the editor has moved on.
- **Interviewer tools.** A private drawer contains notes, rubric, suggestions and evidence links. Show a source revision and Dismiss or Use controls. Suggestions stay private until the interviewer intentionally communicates them.

Below 1,100 px, collapse problem and results into accessible tabs. Below 768 px, prioritize lobby and review, use a single editor panel and recommend a larger viewport for coding. Keep controls reachable without hover.

## Failure copy and recovery

| Condition | Copy and action |
| --- | --- |
| Socket interrupted | “Reconnecting. Your unsynced edits are in this tab.” Warn before closing. Offer copy if the room ends before resync. |
| Peer edited during checkpoint | “The editor changed before the run started. Review the latest version and run again.” |
| Queue delayed | “Your submission is queued. You can keep editing.” Link to history and avoid invented wait estimates. |
| Time limit | “Execution stopped at the time limit.” Show the submitted revision, allowed duration and public diagnostic if available. |
| Runner unavailable | “We couldn’t run this submission.” Distinguish service failure from a failed test and preserve the revision. |
| AI unavailable | “Suggestions are unavailable. Your notes are saved.” Show this only after a confirmed save. Keep manual review available. |
| Missing evidence | “This observation needs review.” Disable acceptance until the citation is repaired or replace it with an explicit human note. |

## Review and operations

Review has a synchronized timeline, read-only source, revision comparison and rubric. Show events only when their sequence has been reached. Clicking evidence seeks to the stored event and highlights the associated code. Identify actor and hint context. Keep original AI text and human edits distinguishable. Require deliberate finalization and preserve a read-only version.

The operator view plots queue depth, oldest wait, completion rate, p95 peer visibility and active workers on a shared time axis. Annotate load start, worker loss and recovery. Show last refresh, sample count and time window. Empty data is “No samples”. A separate local command runs the synthetic load drills.

## Visual and accessibility baseline

Use neutral surfaces, dark ink (#17202A), teal actions (#00695C), amber warnings (#854D0E) and red errors (#B42318) on light surfaces. Use a system sans face for controls, a monospace face for code, 16 px reading text and a 4 px spacing scale. Avoid decorative motion. Verify contrast and focus rings in each actual theme. Support keyboard operation, resizable panels, reduced motion, text labels beside status colors and polite announcements for completed runs. Check two independent browser profiles at 1440, 1024 and 390 px with long output, a slow queue and a disconnected peer.

## Screen specification

Follow the [layouts, wireframes and components](../docs/engineering/ui.md). Establish shared tokens and browser checks in [03 Interface](feature-specs/03-interface.spec.md). Each later user-facing feature owns its complete states and responsive behavior. Use realistic interview data in visual tests and actual server responses in operational screens.
