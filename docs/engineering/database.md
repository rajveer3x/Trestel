# PostgreSQL data design

[Executable baseline](schema.sql) defines 23 tables, column types, defaults, constraints, a public fixture view and access indexes. The [migration directory](../../packages/db/migrations) applies the baseline once and adds the migration and seed ledgers and service grants. Use the [database commands](../../README.md#database) for installation. The diagrams show logical relationships and omit redundant owner foreign keys. The SQL controls physical keys.

## Identity, publication and room history

```mermaid
erDiagram
    USERS ||--o{ LOGIN_CREDENTIALS : receives
    USERS ||--o{ SESSIONS : authenticates
    USERS ||--o{ ASSESSMENTS : owns
    ASSESSMENTS ||--o{ VALIDATIONS : tests
    ASSESSMENTS ||--o{ ASSESSMENT_VERSIONS : publishes
    ASSESSMENT_VERSIONS ||--|{ TEST_CASES : freezes
    ASSESSMENT_VERSIONS ||--o{ ROOMS : supplies
    USERS ||--o{ PARTICIPANTS : joins
    ROOMS ||--|{ PARTICIPANTS : admits
    ROOMS ||--o{ INVITES : issues
    ROOMS ||--o{ ROOM_EVENTS : orders
    ROOM_EVENTS ||--o| SNAPSHOTS : captures
    ROOM_EVENTS ||--o| REVISIONS : checkpoints
    ROOM_EVENTS ||--o{ NOTES : anchors
```

A version ID is also the fixture-set ID. It pins language, rubric, limits and image digest. The original authoring document uses the Content schema in [OpenAPI](openapi.json). The public version excludes referenceSource and raw hidden fixtures. The grader reads test_cases. Public responses use public_examples and a server-calculated hidden count.

Migration 003 grants the app role read access to selected identity columns, permission to consume login credentials, and permission to insert or revoke account sessions. Provisioning stays on the administrator socket. The exchange consumes a 32-byte secret hash, revokes any presented session and inserts the new session hash in one transaction. Both expiry checks use the database clock.

Migration 004 gives the app role access to draft columns and published version metadata. Authoring queries scope every read and write by the authenticated owner. A save locks the row, compares `edit_version` and increments it only after accepting the edit. New case values are stored as JSONB in `inputValue` and `expectedValue`. The read projection serializes them to JSON text and supports the seed’s older text fields. Published versions and their fixtures keep their existing write restrictions.

Migration 005 adds a unique non-null room creation key per owner. Room creation resolves the publication under the authenticated owner, inserts the room and its owner participant in one transaction, and uses the existing composite foreign key to enforce publication ownership. Lists order by creation timestamp and room UUID, with both fields in the cursor. The guest projection reads participant membership and omits review status. The role grants expose review status and ordering columns without the review body.

The administrator can install the reviewed seed for a provisioned local owner using `pnpm db:seed --owner-alias`. Each copy has its own immutable version ID and fixture set and a ledger entry. Repeating the command preserves existing drafts and publications.

Migration 006 grants scoped writes for invitation admission, consent and access revocation. All three operations serialize on the room row. Redemption consumes the invitation, creates the candidate identity and participant, records the initial consent event, and inserts the guest session in one transaction. Later consent changes update the participant and append a `shared` event under the same lock. Repeating the same consent value adds no event. The event policy permits the app to insert only candidate consent events with a boolean `aiAllowed` payload.

Migration 007 grants the app lifecycle timestamp and snapshot writes, plus reads of committed shared edit bytes. It keeps private history outside that read grant. The collaboration role can read the deadline to enforce edit admission. A schema rollback uses a pre-migration backup with its matching API version. Preserve any newer room events and snapshots before restoring an older backup.

Room deletion revokes outstanding invitations and scoped guest sessions in the same transaction as the deletion marker. Private room reads and the copilot consent view exclude deleted rooms. Physical cleanup remains a later feature.

## Execution and reviewer evidence

```mermaid
erDiagram
    REVISIONS ||--o{ SUBMISSIONS : fixes_source
    SUBMISSIONS ||--o{ ATTEMPTS : leases
    ATTEMPTS ||--o| OUTCOMES : wins
    SUBMISSIONS ||--o| OUTCOMES : finalizes
    SUBMISSIONS o|--o{ OUTBOX : dispatches
    VALIDATIONS o|--o{ OUTBOX : dispatches
    AI_DRAFTS o|--o{ OUTBOX : dispatches
    ROOMS o|--o{ AI_DRAFTS : grounds
    ASSESSMENTS o|--o{ AI_DRAFTS : scopes
    AI_DRAFTS ||--o| AI_USAGE : meters
    AI_DRAFTS ||--o{ DRAFT_ACTIONS : records
    ROOMS ||--o{ REVIEWS : versions
    REVIEWS ||--o{ REVIEW_EVIDENCE : cites
    ROOM_EVENTS ||--o{ REVIEW_EVIDENCE : supports
```

One outbox entry refers to exactly one dispatch target. The AI scope is either an assessment or a room. Reviews are append-only versions. Use review_evidence as the relational projection of dimensions[].evidenceIds. Require equality with the JSON array on write. The terminal verdict lives in outcomes. Failed infrastructure and cancellation have no candidate verdict.

## Write transactions

1. **Publish.** Lock the assessment. Match edit_version, validation owner, version, image and passed state. Validate the rubric has exactly four unique dimensions and 2–12 ordered cases with both visibilities. Allocate the next publication number and insert version plus cases atomically. Bind the published version to validation_id and return that version on a repeated publication. Only the reviewed seed may omit the validation link. A later save increments edit_version. Reject obsolete validation work. The first rooms can use the bundled question loaded by `pnpm db:seed`. Interactive publication of custom code requires spec 15.
2. **Invite.** Lock the lobby room. Revoke unused invites including expired ones before replacement. On redemption conditionally set redeemed_at only if valid, unused and unrevoked. Require exactly one row, insert a pseudonymous guest, participant and hashed session, then commit. A losing transaction rolls back entirely. Verify the owner participant matches rooms.owner_id and roles match users.role.
3. **Write an event.** Lock the room, reject deletion or disallowed state, increment next_seq and use the previous value. Insert the event and the dependent revision, note or dispatch in that transaction. Start stores the deadline and initial snapshot. Edit admission checks the database time after taking the lock. End applies accepted edits after the latest snapshot and commits a final snapshot with the state change. A sweep looks for overdue live rooms using the persisted deadline and skips locked rows. Order by room sequence even when timestamps tie. System events use a null actor.
4. **Dispatch.** Claim due outbox rows in short batches with FOR UPDATE SKIP LOCKED. Advance available_at to hold a temporary claim. Commit before contacting Redis. Mark delivery only after confirmation. Periodically recover expired claims. Repeated delivery is expected.
5. **Finalize.** Lock room then submission then attempt. Require running, matching active_attempt_id and an unexpired lease according to database time. Insert outcome, close attempt, clear active_attempt_id, transition to finished and append one result event. Roll back all writes on a lost fence. The same lock order applies to recovery and cancellation.
6. **Review.** Lock the room, compare the highest version with expectedVersion and reject any write after final. Insert the next version and evidence links together. Reject duplicate dimensions, cross-room events or a final review lacking an explanation of pending results.

## Reads and permissions

| Query | Index path and bounds |
| --- | --- |
| Interview list | rooms_owner with owner, deleted_at IS NULL and descending time, then ID. Use a matching descending cursor. |
| Replay | room_events primary key for seq > cursor, at most 200 rows. Snapshot primary key scanned backward with seq <= target. |
| Room history | submission_history with (created_at,id) below the last returned pair. Limit 100. |
| Worker recovery | due_attempt and pending_age partial indexes. Check lease and state again under lock. |
| Cleanup and expiry | rooms_purge, rooms_deadline, login_expiry and sessions_expiry. Batch deletes and log aggregate counts. |
| Draft and costs | draft_owner plus usage_time. Serialize reservations under a daily budget lock. |

For descending timestamp and ID cursors use descending ID consistently in migrations. Verify with EXPLAIN ANALYZE on fixtures sized to the workload. Do not index raw source, model text or event payloads by default.

Use a migration role for DDL. Revoke blanket table access from application identities. Give the room process access to membership, event and checkpoint operations. Expose constrained procedures or views for protected writes and public reads. Allow only the trusted grader to read published hidden cases. The API authoring module may write owner-scoped drafts. Deny UPDATE and DELETE on published versions, cases, events, revisions, outcomes and review versions to runtime roles. A separately authenticated purge role handles expiry. Schema constraints cannot enforce all these grants, state transitions or object-level permissions.

Feature 02 uses a dedicated `trestel` schema owned by `trestel_migrator`. The application role reads public problems and membership columns. The room role can append shared edits, update `next_seq` and read the shared event view. The grader reads raw published cases and runtime metadata. The copilot can inspect consent and the cleanup role can read expiry metadata. Expand each role's grants when its write operations land. Repositories accept trusted IDs from the calling service and enforce room membership where they build the public projection or append an edit.

## Expiry and recovery

On deletion set deleted_at and purge_at, revoke sessions, disconnect clients and reject pending writes. Cancel active attempts, clear active pointers and remove queued references. Delete dependent rows in reverse order, including outbox, actions, usage, reviews and links, drafts, notes, outcomes, attempts, submissions, snapshots, revisions and events. Remove guest sessions, invites and memberships before the room and unreferenced guest. Keep only aggregate cost counters without content. Clean assessment drafts independently from reusable published versions. Reapply deletion records before serving a restored backup.

[PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) describe the underlying keys and checks.
