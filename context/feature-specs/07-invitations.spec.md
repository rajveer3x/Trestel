# 07 Private invitation and candidate lobby

Invite exactly one candidate, disclose recording and obtain a separate choice about AI processing.

**Build order** — [06 Interview dashboard and room creation](06-interview-workspace.spec.md)

**Milestone and requirements** — M1 R2 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Threat model](../../docs/engineering/security.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/invites`, `DELETE /v1/rooms/{roomId}/invites/{inviteId}`, `POST /v1/invites/redeem`, `PUT /v1/rooms/{roomId}/consent`.

1. Add Copy invitation, Revoke and Replace actions to the owner lobby. Mint 32 random bytes, store a hash, expire after 15 minutes and revoke any prior open link in the same transaction. Provide clear copy confirmation and avoid storing the raw link after display.

2. Build /join with token in the fragment. Remove it from visible history immediately, collect a pseudonym and explain code history, access and retention before redeeming. Offer an independent AI opt-in, initially off. Use a room-scoped guest session and present the task only after Start.

3. Make redemption atomic with participant creation. Show readiness to both clients through bounded refresh until live updates exist. Allow the candidate to withdraw AI permission, persist the change and publish an authorized event. Preserve the manual path and revoke active guest access on room deletion.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Race redemption in isolated browsers and assert one winner, one participant and no orphan identity. Check expiry, reissue, revocation, already-occupied lobby and cross-room denial.

- [ ] Inspect network logs, browser history and telemetry for token leaks. Verify opt-out survives reload and the owner sees the updated state.

## Try it yourself

1. Create an invite, replace it and try the old link in a private window. Open the new link, enter a display name and join with AI off.

2. Open the same link in a third profile. Expect rejection. Toggle permission in the joined profile and check the owner lobby.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why the fragment is removed, how the transaction handles simultaneous clicks and why consent is separate from admission. Point to the relevant code and explain one trade-off.

Next in sequence is [08 Start, timing and end of interview](08-room-lifecycle.spec.md).
