# 06 Interview dashboard and room creation

An owner can find an interview, start a lobby from a published version and return to it later.

**Build order** — [05 Assessment library and question editor](05-assessment-authoring.spec.md)

**Milestone and requirements** — M1 R1 R2 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/rooms`, `POST /v1/rooms`, `GET /v1/rooms/{roomId}`.

1. Build /interviews with a concise heading, New interview action, status filters and paged rows showing challenge, state, duration and time. Route each row to its lobby, active room or review as those surfaces become available. Handle first visit and empty filters.

2. Create an interview by selecting an owned publication including its number. Use the seeded publication for this milestone. Insert the room and owner participant in one transaction and pin the version. Reject foreign, missing and draft IDs. Disable double-clicks and reconcile an uncertain response through the list before resending.

3. Render the lobby at /rooms/:roomId with version, duration, language, participant slots and accurate waiting state. Add server-derived guest presence and role-filtered projections. Keep private review status owner-only.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Create a room, reload in a fresh owner session and find the same ID. A draft edit cannot change its pinned version. Exercise pagination with identical timestamps.

- [ ] Try a different owner’s room ID and version ID. Both are inaccessible. Confirm an operator cannot create a room.

## Try it yourself

1. Go to Interviews → New interview, select First occurrence and create a room. Copy its URL, navigate back and reopen the same row.

2. Sign in as the second owner in a separate browser profile. Paste the URL. Expect an unavailable-room message with no title or private detail.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why a room pins a publication and how ownership checks differ from hiding a navigation link. Point to the relevant code and explain one trade-off.

Next in sequence is [07 Private invitation and candidate lobby](07-invitations.spec.md).
