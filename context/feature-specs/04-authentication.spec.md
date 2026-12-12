# 04 Sign-in, sessions and authorization

Let a provisioned interviewer or operator sign in securely and recover a session on refresh.

**Build order** — [03 The shared interface and responsive shell](03-interface.spec.md)

**Milestone and requirements** — M1 R2 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Threat model](../../docs/engineering/security.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/session`, `GET /v1/session`, `DELETE /v1/session`.

1. Build an administrator-only local CLI to provision a named owner or operator and issue a ten-minute single-use credential. Store a hash, show the secret only in the invoking terminal and allow repeat sign-in with a fresh credential. Document revocation and expiry.

2. Create /sign-in with one credential field and accessible validation. Exchange atomically, rotate the protected session cookie and return the identity plus session-bound CSRF token. Restore identity on reload. Enforce exact origin, JSON mutations, expiry, logout, rate limits and protected role routing.

3. Add server-side principal and ownership helpers for later routes. Use a minimal signed-in account view until each workspace exists. Clear private state and caches on logout, including across tabs. Provide reusable test identities without production bypasses.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Race two exchanges of one credential. Exactly one succeeds. Reject a reused or expired credential, forged role, missing CSRF header and disallowed origin.

- [ ] Verify cookie flags over HTTPS, session recovery, logout across tabs and operator denial on an owner-only test route. Confirm logs contain no secret.

## Try it yourself

1. Issue a credential with the new `pnpm auth:issue --role owner --alias Raj` command. Open /sign-in, paste it and refresh. Expect to stay signed in.

2. Sign out and reuse that credential. Expect a safe error. Issue a new credential and verify entry works again.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Follow the one-time credential into a hashed session. Explain the separate purposes of cookie flags, origin checks and CSRF tokens. Point to the relevant code and explain one trade-off.

Next in sequence is [05 Assessment library and question editor](05-assessment-authoring.spec.md).
