# HTTP API v1

[OpenAPI 3.1 contract](openapi.json) contains every proposed browser HTTP operation, parameter, request body, response body, status and error code for the first release. Import it in an OpenAPI viewer. [System design](system.md) defines the separate WebSocket and private runner protocols. Operator load generation runs out of band. No public endpoint starts a stress test.

## Access and transport

Use HTTPS on one origin. A member has any valid session. An owner controls the named resource. A pair consists of that room’s owner and candidate. Verify ownership through parent rows on every nested ID. Return 404 for an absent or foreign object, 403 for a disallowed action on a visible object. Operator access is separate. Never accept actor, timestamps, fixture visibility overrides or runtime arguments from the client during execution.

For provisioned owner or operator access, issue a 32-byte random one-time login credential via a local operator console. Store only its hash, principal and ten-minute expiry. Consume in a conditional update. Guests use a separate invite fragment with 15-minute expiry. Remove it from browser history and redeem in the body. Both paths set an opaque, rotated __Host-trestel cookie with Secure, HttpOnly, Path=/, SameSite=Lax, no Domain and a four-hour maximum. Validate Origin and JSON for unauthenticated exchanges. Require a session-bound CSRF header on authenticated mutations. Reject cross-origin reads. Set Cache-Control to no-store on private responses.

For sign-in, an unavailable, expired or consumed credential returns 409 `state_conflict` with the same message. Five unsuccessful exchanges from one source fill a one-minute budget on the API process. While that budget is full, return 429 with `Retry-After`. The trusted loopback proxy must overwrite the forwarding address with its observed client address. Authenticated logout uses the bodyless DELETE contract with both Origin and X-CSRF-Token.

## Operations

A dash means no body. Types are named exactly as in the contract. Time is UTC. IDs are UUIDs. Collections with cursor and limit default to 25 and cap at 100. Sort newest timestamp then UUID descending, sign the cursor with the endpoint, identity and filters. Events use ascending sequence, after=0 starts history. Snapshot lookup takes at=seq. Omit optional fields when absent.

| Method and path | Role | Request | Success | Rule |
| --- | --- | --- | --- | --- |
| `GET /health/live` | public | — | 200 Health | Process responds independently of dependencies. |
| `GET /health/ready` | public | — | 200 Health | Bound database and queue probes to one second. |
| `POST /v1/session` | public | Login | 200 Identity | Exchange one single-use owner or operator credential. |
| `GET /v1/session` | member | — | 200 Identity |  |
| `DELETE /v1/session` | member | — | 204 — | Revoke and close sockets. |
| `POST /v1/invites/redeem` | public | Redeem | 201 Identity | Atomically consume an open invitation. |
| `GET /v1/assessments` | owner | — | 200 AssessmentPage |  |
| `POST /v1/assessments` | owner | Content | 201 Assessment |  |
| `GET /v1/assessments/{assessmentId}` | owner | — | 200 Assessment |  |
| `PUT /v1/assessments/{assessmentId}` | owner | Edit | 200 Assessment | Match editVersion and invalidate earlier validations. |
| `POST /v1/assessments/{assessmentId}/validate` | owner | Validate | 202 Validation | Validate the exact draft using the isolated runner. |
| `GET /v1/assessments/{assessmentId}/validations/{validationId}` | owner | — | 200 Validation |  |
| `POST /v1/assessments/{assessmentId}/publish` | owner | Publish | 201 Version | Require matching passed validation and complete rubric. |
| `POST /v1/assessments/{assessmentId}/blueprint` | owner | Prepare | 202 Draft |  |
| `POST /v1/assessments/{assessmentId}/question` | owner | QuestionRequest | 202 Draft | Require a reviewed blueprint on this assessment. |
| `GET /v1/rooms` | owner | — | 200 RoomPage | Optional state and creationKey filters. |
| `POST /v1/rooms` | owner | NewRoom | 201 Room | Pin an owned publication. An optional UUID Idempotency-Key identifies the create attempt. |
| `GET /v1/rooms/{roomId}` | pair | — | 200 Room | Omit reviewStatus for guests. |
| `GET /v1/rooms/{roomId}/problem` | pair | — | 200 Problem | Available after Start. Includes final code after End. |
| `DELETE /v1/rooms/{roomId}` | owner | — | 204 — | Revoke access immediately and make the room eligible for physical cleanup. |
| `POST /v1/rooms/{roomId}/invites` | owner | — | 201 Invite | Replace an unused lobby invite. |
| `DELETE /v1/rooms/{roomId}/invites/{inviteId}` | owner | — | 204 — |  |
| `PUT /v1/rooms/{roomId}/consent` | candidate | Consent | 200 Consent | Revocation stops queued model calls. |
| `POST /v1/rooms/{roomId}/start` | owner | — | 200 Room | Requires a joined candidate. Repeat while live is a no-op. |
| `POST /v1/rooms/{roomId}/end` | owner | — | 200 Room | Repeat to same state is a no-op. |
| `GET /v1/rooms/{roomId}/events` | pair | — | 200 Events | Advance throughSeq across private gaps. |
| `GET /v1/rooms/{roomId}/snapshot` | owner | — | 200 Snapshot | Latest checkpoint snapshot at or before requested sequence. |
| `GET /v1/rooms/{roomId}/revisions/{revisionId}` | pair | — | 200 Revision |  |
| `POST /v1/rooms/{roomId}/submissions` | pair | Submit | 202 Receipt | Require Idempotency-Key. Only candidates may use submit mode. |
| `GET /v1/rooms/{roomId}/submissions` | pair | — | 200 SubmissionPage |  |
| `GET /v1/submissions/{submissionId}` | pair | — | 200 Submission |  |
| `GET /v1/rooms/{roomId}/notes` | owner | — | 200 NotePage |  |
| `POST /v1/rooms/{roomId}/notes` | owner | NewNote | 201 Note |  |
| `PUT /v1/rooms/{roomId}/review` | owner | ReviewWrite | 200 Review | First write expects 0. Final requires ended room and four unique dimensions. |
| `GET /v1/rooms/{roomId}/review` | owner | — | 200 Review |  |
| `POST /v1/rooms/{roomId}/suggestions` | owner | Suggest | 202 Draft | Require consent. Revision mandatory except for summary. |
| `GET /v1/drafts/{draftId}` | owner | — | 200 Draft |  |
| `POST /v1/drafts/{draftId}/actions` | owner | DraftAction | 204 — | Supply replacement only for edit. Saves disposition, never a rating. |
| `GET /v1/assessments/{assessmentId}/versions` | owner | — | 200 VersionPage | List published versions for this parent only. |
| `GET /v1/assessments/{assessmentId}/drafts` | owner | — | 200 DraftPage | List preparation drafts for this parent only. |
| `GET /v1/rooms/{roomId}/drafts` | owner | — | 200 DraftPage | List consented interview drafts for this parent only. |
| `GET /v1/ops/metrics` | operator | — | 200 Ops | Aggregate metrics only. Latest 60-second window. |

## Acceptance example

A candidate with a valid session posts to `/v1/rooms/01b8fce3-3471-41dd-a303-bac9e43a2e05/submissions`. Include `Content-Type: application/json`, the current CSRF token and `Idempotency-Key: 44b98100-a71d-4612-ab86-f1e6391edf51`.

```json
{"mode":"submit","revisionId":"207733d6-633e-4830-84d9-cf092dfcf836"}
```

The first durable response is HTTP 202. Retry with the same body and key after a lost response. Return the same submission even when the room has since ended, after checking access and before testing live state.

```json
{"submissionId":"fa19aa09-9b91-4a05-a7b8-0c9938480b09","revisionId":"207733d6-633e-4830-84d9-cf092dfcf836","state":"accepted","statusUrl":"/v1/submissions/fa19aa09-9b91-4a05-a7b8-0c9938480b09"}
```

Reusing that key with a changed body yields HTTP 409.

```json
{"code":"key_conflict","message":"This request key already identifies another submission.","traceId":"demo-04"}
```

## Validation and recovery

- **400** — invalid_request.
- **401** — session_required.
- **403** — forbidden, csrf_failed, ai_disabled.
- **404** — not_found.
- **409** — state_conflict, key_conflict, stale_version, invalid_evidence, invite_unavailable, validation_required.
- **413** — too_large.
- **415** — unsupported_media.
- **422** — invalid_content.
- **429** — rate_limited, budget_exceeded.
- **503** — unavailable.

For 400, 413, 415 or 422 correct the body. For 401 return to sign-in. For 403 or 404 stop. For 409 reload current state without discarding unsaved edits. Honor Retry-After on 429. Back off on 503 and reconcile uncertain writes before retrying. Never expose raw driver errors.

Room creation accepts an optional UUID `Idempotency-Key` per owner. After an uncertain response, query `GET /v1/rooms?creationKey=<key>` before resending. A matching retry returns the existing accessible room. Reusing the key with another owned publication returns 409 `key_conflict`. Keys are retained with the rooms. Room responses include the pinned publication number, language and creation time. Guest presence reflects the candidate participant row. Review status appears only in the owner projection.

Copy the newly issued invitation as `/join#token=<token>`. Only the issuance response returns the secret. The join client replaces the current history entry before the router starts and sends the token in the JSON redemption body. Invalid, expired, replaced, revoked, used or occupied invitations return the same 409 `invite_unavailable` response. The API allows five failed redemption attempts per source per minute and supplies `Retry-After` on 429. Room detail adds the participants’ display names and an owner-only invitation summary with the ID and expiry. The client checks the room every three seconds while a lobby tab is visible.

Start and End take no body. The server calculates `endsAt` from `startedAt` and the pinned version's duration. The client uses the HTTP `Date` response header and `endsAt` for its countdown and checks for room changes every three seconds while a live tab is visible. A delayed expiry sweep records the deadline as `endedAt`. Problem access requires membership and a started room. The ended response can add `finalSource` from the frozen snapshot. `starter` still holds the publication's initial code.

The HTTP body ceiling is 26 MiB for assessment authoring and 128 KiB for other JSON requests. Enforce source byte limits after decoding. Fixture input and expected are JSON-encoded strings. Parse once to JSON values before storing. Cap the decoded input at 2 MiB per case. Compare exactly one parsed JSON integer for the reference task. Require at least one public and one hidden case on publish. Allow incomplete authoring drafts. Keep draft-only reference source off all published projections. An owner can prepare a draft manually. A successful validation must refer to the current edit version and runtime digest.

Assessment authoring adds optional `constraints` on Content and Problem and optional `updatedAt` on Assessment. Saved drafts include the database timestamp. Assessment and version cursors bind the timestamp and ID to the endpoint, owner and, for version lists, assessment ID. They expire on an API restart. The library can return a shorter page for larger drafts and supplies the next cursor when more items exist.

A finished run has a verdict and publicResults. Submit adds aggregate hidden counts only when hidden cases ran. Omit the counts for a public early stop and store zero attempted hidden cases. When only hidden cases fail, report hidden_failed with no per-case detail. Infrastructure failures have failure and no candidate verdict. A pending result carries neither. For edit events send only updateBase64, for checkpoints revisionId, for acceptance and result both revisionId and submissionId, for owner-only note events noteId, and for consent aiAllowed. Exclude other payload fields. A ready AI draft requires output. Validate all conditional rules in domain tests as well as schema checks.

Sources include the [OpenAPI specification](https://spec.openapis.org/oas/v3.1.0.html) and [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
