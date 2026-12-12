# 03 The shared interface and responsive shell

Give Trestel one consistent visual language from sign-in to review.

**Build order** — [02 Migrations, data ownership and seed](02-database.spec.md)

**Milestone and requirements** — M0 R2 R3 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Screen layouts](../../docs/engineering/ui.md).

1. Create apps/web using React and TypeScript, a typed router, the same-origin API and socket proxy, and a local HTTPS origin. Give pnpm dev a single documented web entry. Define color, type, spacing, focus and motion tokens from the UI reference.

2. Implement AppShell, RoomShell, Field, Button, Tabs, SplitPane, StatusText, Dialog, Toast and ErrorBoundary as accessible primitives. Give the workspace and live room distinct navigation density. Include loading, offline, permission and retry states. Keep unimplemented actions out of navigation.

3. Provide a development-only component gallery with a realistic long problem, code-shaped text, public result and private note examples. Use fixtures only in this gallery and tests. Set up browser testing, screenshot baselines and accessibility checks.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Verify 1440, 1024 and 390 px layouts, 200% zoom, keyboard tab order, contrast, reduced motion and dialog focus return. Inspect long text and an unbroken ID.

- [ ] Confirm production routing excludes the gallery. Simulate an API outage and restore service without losing form input.

## Try it yourself

1. Start `pnpm dev` and visit `/dev/ui` at the printed web origin. Open a dialog, press Escape, and confirm focus returns to its trigger.

2. Resize from desktop to a phone width. Switch tabs by keyboard and inspect the long error and code sample for clipped controls.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain how shared tokens prevent drift and why a coding workspace needs different scrolling and focus behavior from an interview list. Point to the relevant code and explain one trade-off.

Next in sequence is [04 Sign-in, sessions and authorization](04-authentication.spec.md).
