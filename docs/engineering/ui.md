# Trestel screen and interaction specification

Optimize the interview room for sustained reading, editing and comparison. Keep the editor’s position stable when results arrive. Give owners room for private judgment without making the candidate watch administrative work. [Shared UI behavior](../../context/ui-context.md) defines copy and role boundaries.

## Components and layout

| Area | Component tree and primary action |
| --- | --- |
| /sign-in and /join | AccessLayout → IdentityField, PrivacyNotice, AIChoice, AccessError, SubmitButton. Center a 440 px form with one heading. Join explains retained history before admission. |
| /interviews | AppShell → WorkspaceHeader, InterviewFilters, InterviewTable, Pagination. New interview sits beside the heading. Place live rows before ended rows within an explicitly selected group. Use actual server order within each group. |
| /assessments | AppShell → LibraryToolbar, AssessmentList, VersionPicker. Each row identifies draft versus published version and the next useful action. |
| /assessments/new and /assessments/:id | AuthoringLayout → SectionNav, DraftForm, CandidatePreview, ValidationSummary, SaveBar. Split form and preview 56/44. Separate reference code from starter. Use text and lock icon for private cases. |
| Lobby | RoomHeader → ParticipantList, InviteControls, ConsentSummary, StartButton. Keep the waiting state visible without revealing the prompt. |
| /rooms/:roomId | RoomShell → SessionBar, ProblemPane, CodePane, ResultsPane, OwnerDrawer. Restore local pane widths per device. Shared editing never synchronizes layout. |
| /rooms/:roomId/review | ReviewShell → ReplayToolbar, SourceDiff, EventTimeline, EvidenceInspector, RubricForm, FinalizeDialog. Selection persists in a route query with a validated event ID. |
| /ops | OperatorShell → TimeRange, QueuePlot, WorkerPlot, LatencyPlot, RecoveryEvents. Align time axes and support a text table alternative. |

## Live room at laptop width

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ First occurrence         Candidate + interviewer       Synced       19:42   │
├───────────────────┬────────────────────────────────────┬─────────────────────┤
│ Problem           │ solution.js         JavaScript     │ Results   History   │
│                   │                                    │                     │
│ Find the first    │  1  function firstIndex(a, x) {    │ Revision 7          │
│ matching index.   │  2    let lo = 0                   │ Time limit reached  │
│                   │  3    let hi = a.length            │                     │
│ Examples          │  4    …                            │ View submitted code │
│ Constraints       │                                    │                     │
├───────────────────┴────────────────────────────────────┴─────────────────────┤
│ Line 4, column 5                           Run examples     Submit solution │
└──────────────────────────────────────────────────────────────────────────────┘
```

Use a 56 px session bar and 52 px command bar. The work area fills the remaining viewport. Split 26/50/24 with keyboard-adjustable separators and a Reset layout action. Each pane scrolls independently. At 768–1099 px keep code visible and combine Problem, Results and History in one switchable side pane. Below 768 px use one mounted editor and full-width tabs. Respect the on-screen keyboard and safe areas.

In the owner view, Notes and Copilot occupy private tabs in the right pane. Switching tabs preserves the result selection and unsaved notes. Replace Submit with the owner’s private controls and separate End from Run. Ask for confirmation on End, keep cancel focused and return focus on dismissal. In the candidate view the private components and their data hooks are absent.

## Review behavior

```text
Interview ended        First occurrence             Draft saved    Finalize
┌──────────────────────────────────────────────┬──────────────────────────────┐
│ Revision 7   →   Revision 8     Compare      │ Termination                  │
│ − lo = mid                                   │ Evidence   S12  Hint  S13    │
│ + lo = mid + 1                               │ Reviewer rating  [Choose]    │
│                                              │ Rationale                    │
├──────────────────────────────────────────────┤ [Editable reviewer text]     │
│ 08:42  Run failed     09:12 Hint    12:48 Fix│ Open evidence   Save draft   │
└──────────────────────────────────────────────┴──────────────────────────────┘
```

Allocate 62% to source and timeline, 38% to the rubric. Highlight the selected event, mark interviewer assistance explicitly and link the exact code revision. Opening evidence preserves unsaved rubric text and scroll position. Show inline diffs below 1100 px. Use stacked evidence and rubric tabs below 768 px. A missing event shows an explicit unresolved state and prevents accepting the affected claim.

## Design tokens and review criteria

- Use a quiet off-white canvas #F6F8FA with white working surfaces, ink #17202A and separators #D6DFE5. A deep slate editor #142230 with light text #E6EDF3 provides a stable code focus. Test syntax colors separately. Use teal #00695C for primary actions, blue #175CD3 for focus, amber #854D0E for delays and red #B42318 for destructive or failed actions. Pair every color with text or an icon label.
- Use system sans, 24/32 page titles, 18/26 section titles, 16/24 body, 14/20 labels and a 14/22 monospace editor. Tabular figures keep the timer and metrics stable. Space on a 4 px grid, 16 px panel padding, 24 px page gutters and 6 px control corners. Prefer separators to nested panels.
- Keep a single primary action per task. Use 40 px controls on desktop and 44 px touch targets. Provide visible focus, skip links, labeled form errors, a screen-reader editor mode, keyboard resizing and text alternatives for diffs. Verify normal text contrast of at least 4.5:1. Honor reduced motion.
- First load reserves layout space. Empty history explains how to run examples. Failed saves preserve input and offer Retry. Announce verdicts politely once. Keep network failure separate from code failure. Never show a fabricated queue estimate or saved indicator.
- Capture desktop, tablet and phone views at 1440×900, 1024×768 and 390×844. Include a long title, 64 KiB output, hidden failure, offline editor, dismissed hint, review conflict and expired invite. Test navigation using the keyboard alone, 200% zoom and two distinct browser identities.
