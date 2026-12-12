-- Proposed PostgreSQL baseline for an empty database. Run once in a disposable DB.
-- Roles, grants, trigger-independent authorization and retention are in database.md.
BEGIN;
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject text UNIQUE NOT NULL,
 role text NOT NULL CHECK(role IN ('owner','operator','candidate')),
 alias text NOT NULL CHECK(char_length(alias) BETWEEN 1 AND 64),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE login_credentials (
 secret_hash bytea PRIMARY KEY CHECK(octet_length(secret_hash)=32), user_id uuid NOT NULL REFERENCES users,
 expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX login_expiry ON login_credentials(expires_at);
CREATE TABLE assessments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES users,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 draft jsonb NOT NULL CHECK(jsonb_typeof(draft)='object'),
 edit_version int NOT NULL DEFAULT 1 CHECK(edit_version>0),
 updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,owner_id)
);
CREATE INDEX assessments_owner ON assessments(owner_id,updated_at DESC,id DESC);
CREATE TABLE validations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assessment_id uuid NOT NULL REFERENCES assessments,
 edit_version int NOT NULL CHECK(edit_version>0), image_digest text NOT NULL CHECK(image_digest ~ '^sha256:[0-9a-f]{64}$'),
 state text NOT NULL CHECK(state IN ('pending','passed','failed','unavailable')),
 message text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(assessment_id,id)
);
CREATE INDEX validation_version ON validations(assessment_id,edit_version,created_at DESC);
CREATE TABLE assessment_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assessment_id uuid NOT NULL, owner_id uuid NOT NULL,
 number int NOT NULL CHECK(number>0), language text NOT NULL CHECK(language='javascript'),
 title text NOT NULL, prompt text NOT NULL, starter text NOT NULL CHECK(octet_length(starter)<=65536),
 constraints text CHECK(length(constraints)<=4000),
 duration_min int NOT NULL CHECK(duration_min BETWEEN 10 AND 120),
 rubric jsonb NOT NULL CHECK(jsonb_typeof(rubric)='array'),
 limits jsonb NOT NULL CHECK(jsonb_typeof(limits)='object'),
 image_digest text NOT NULL CHECK(image_digest ~ '^sha256:[0-9a-f]{64}$'),
 published_at timestamptz NOT NULL DEFAULT now(), validation_id uuid UNIQUE,
 FOREIGN KEY(assessment_id,validation_id) REFERENCES validations(assessment_id,id),
 FOREIGN KEY(assessment_id,owner_id) REFERENCES assessments(id,owner_id),
 UNIQUE(assessment_id,number), UNIQUE(id,owner_id)
);
CREATE TABLE test_cases (
 version_id uuid NOT NULL REFERENCES assessment_versions, ordinal smallint NOT NULL CHECK(ordinal BETWEEN 1 AND 12),
 visibility text NOT NULL CHECK(visibility IN ('public','hidden')),
 input jsonb NOT NULL, expected jsonb NOT NULL, PRIMARY KEY(version_id,ordinal)
);
CREATE VIEW public_examples AS SELECT version_id,ordinal,input,expected FROM test_cases WHERE visibility='public';
CREATE TABLE rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL, version_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'lobby' CHECK(state IN ('lobby','live','ended')),
 next_seq bigint NOT NULL DEFAULT 1 CHECK(next_seq>0), created_at timestamptz NOT NULL DEFAULT now(),
 started_at timestamptz, ends_at timestamptz, ended_at timestamptz,
 deleted_at timestamptz, purge_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 creation_key uuid,
 UNIQUE(id,version_id), UNIQUE(id,owner_id),
 FOREIGN KEY(version_id,owner_id) REFERENCES assessment_versions(id,owner_id),
 CHECK((state='lobby' AND started_at IS NULL AND ended_at IS NULL) OR
 (state='live' AND started_at IS NOT NULL AND ended_at IS NULL) OR
 (state='ended' AND ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX rooms_creation_key ON rooms(owner_id,creation_key) WHERE creation_key IS NOT NULL;
CREATE INDEX rooms_owner ON rooms(owner_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
CREATE INDEX rooms_purge ON rooms(purge_at);
CREATE INDEX rooms_deadline ON rooms(ends_at) WHERE state='live';
CREATE TABLE participants (
 room_id uuid NOT NULL REFERENCES rooms, user_id uuid NOT NULL REFERENCES users,
 role text NOT NULL CHECK(role IN ('candidate','owner')), ai_allowed boolean NOT NULL DEFAULT false,
 joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(room_id,user_id), UNIQUE(room_id,role)
);
CREATE TABLE sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
 room_id uuid, secret_hash bytea UNIQUE NOT NULL CHECK(octet_length(secret_hash)=32),
 expires_at timestamptz NOT NULL, revoked_at timestamptz,
 FOREIGN KEY(room_id,user_id) REFERENCES participants(room_id,user_id)
);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE INDEX sessions_actor ON sessions(user_id,room_id);
CREATE TABLE invites (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL REFERENCES rooms,
 token_hash bytea NOT NULL UNIQUE CHECK(octet_length(token_hash)=32),
 expires_at timestamptz NOT NULL, redeemed_at timestamptz, revoked_at timestamptz,
 CHECK(redeemed_at IS NULL OR revoked_at IS NULL)
);
CREATE UNIQUE INDEX one_open_invite ON invites(room_id) WHERE redeemed_at IS NULL AND revoked_at IS NULL;
CREATE TABLE room_events (
 room_id uuid NOT NULL REFERENCES rooms, seq bigint NOT NULL CHECK(seq>0),
 id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE, actor_id uuid, kind text NOT NULL,
 visibility text NOT NULL CHECK(visibility IN ('shared','owner')),
 client_request_id uuid, payload jsonb NOT NULL DEFAULT '{}', update_bytes bytea, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(room_id,seq), UNIQUE(room_id,id), FOREIGN KEY(room_id,actor_id) REFERENCES participants(room_id,user_id),
 UNIQUE(room_id,actor_id,client_request_id),
 CHECK((kind='edit')=(update_bytes IS NOT NULL)),
 CHECK(kind<>'edit' OR (client_request_id IS NOT NULL AND actor_id IS NOT NULL))
);
CREATE INDEX event_seek ON room_events(room_id,created_at,seq);
CREATE TABLE snapshots (
 room_id uuid NOT NULL, seq bigint NOT NULL, y_state bytea NOT NULL, sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(room_id,seq), FOREIGN KEY(room_id,seq) REFERENCES room_events(room_id,seq)
);
CREATE TABLE revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL, seq bigint NOT NULL, version_id uuid NOT NULL,
 source text NOT NULL CHECK(octet_length(source)<=65536), sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 FOREIGN KEY(room_id,seq) REFERENCES room_events(room_id,seq), FOREIGN KEY(room_id,version_id) REFERENCES rooms(id,version_id),
 UNIQUE(room_id,id), UNIQUE(room_id,seq)
);
CREATE TABLE submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL, revision_id uuid NOT NULL, actor_id uuid NOT NULL,
 mode text NOT NULL CHECK(mode IN ('run','submit')), request_key uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'accepted' CHECK(state IN ('accepted','queued','running','finished','failed','cancelled')),
 active_attempt_id uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(room_id,actor_id,request_key), UNIQUE(room_id,id),
 FOREIGN KEY(room_id,revision_id) REFERENCES revisions(room_id,id),
 FOREIGN KEY(room_id,actor_id) REFERENCES participants(room_id,user_id),
 CHECK((state='running')=(active_attempt_id IS NOT NULL))
);
CREATE INDEX submission_history ON submissions(room_id,created_at DESC,id DESC);
CREATE INDEX pending_age ON submissions(updated_at) WHERE state IN ('accepted','queued','running');
CREATE TABLE attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL REFERENCES submissions,
 ordinal smallint NOT NULL CHECK(ordinal BETWEEN 1 AND 3), worker_id text NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz NOT NULL, ended_at timestamptz,
 failure_class text, metrics jsonb NOT NULL DEFAULT '{}',
 UNIQUE(submission_id,ordinal), UNIQUE(submission_id,id)
);
ALTER TABLE submissions ADD FOREIGN KEY(id,active_attempt_id) REFERENCES attempts(submission_id,id);
CREATE INDEX due_attempt ON attempts(lease_until) WHERE ended_at IS NULL;
CREATE TABLE outcomes (
 submission_id uuid PRIMARY KEY REFERENCES submissions, attempt_id uuid NOT NULL,
 verdict text NOT NULL CHECK(verdict IN ('passed','wrong_answer','timeout','memory_limit','output_limit','runtime_error','hidden_failed')),
 public_results jsonb NOT NULL CHECK(jsonb_typeof(public_results)='array'),
 hidden_total int NOT NULL CHECK(hidden_total BETWEEN 0 AND 12), hidden_passed int NOT NULL CHECK(hidden_passed BETWEEN 0 AND hidden_total),
 completed_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(submission_id,attempt_id) REFERENCES attempts(submission_id,id)
);
CREATE TABLE notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id uuid NOT NULL, owner_id uuid NOT NULL,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 4000), event_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(room_id,owner_id) REFERENCES rooms(id,owner_id),
 FOREIGN KEY(room_id,event_id) REFERENCES room_events(room_id,id)
);
CREATE TABLE ai_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES users, room_id uuid, assessment_id uuid,
 task text NOT NULL CHECK(task IN ('blueprint','question','follow_up','explanation','summary')),
 revision_id uuid, through_seq bigint, prompt_version text NOT NULL, model_id text NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','ready','unavailable','rejected','stale')),
 input_ref jsonb NOT NULL, output jsonb, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(room_id,owner_id) REFERENCES rooms(id,owner_id),
 FOREIGN KEY(assessment_id,owner_id) REFERENCES assessments(id,owner_id),
 FOREIGN KEY(room_id,revision_id) REFERENCES revisions(room_id,id),
 CHECK((task IN ('blueprint','question') AND assessment_id IS NOT NULL AND room_id IS NULL AND revision_id IS NULL) OR
 (task IN ('follow_up','explanation','summary') AND room_id IS NOT NULL AND assessment_id IS NULL AND through_seq IS NOT NULL)),
 UNIQUE(room_id,id)
);
CREATE INDEX draft_owner ON ai_drafts(owner_id,created_at DESC);
CREATE TABLE ai_usage (
 draft_id uuid PRIMARY KEY REFERENCES ai_drafts, reserved_microusd bigint NOT NULL CHECK(reserved_microusd>=0),
 billed_microusd bigint CHECK(billed_microusd>=0), input_tokens int CHECK(input_tokens>=0), output_tokens int CHECK(output_tokens>=0),
 latency_ms int CHECK(latency_ms>=0), recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_time ON ai_usage(recorded_at);
CREATE TABLE reviews (
 room_id uuid NOT NULL, version int NOT NULL CHECK(version>0), owner_id uuid NOT NULL,
 status text NOT NULL CHECK(status IN ('draft','final')), dimensions jsonb NOT NULL CHECK(jsonb_typeof(dimensions)='array'),
 gap text, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(room_id,version),
 FOREIGN KEY(room_id,owner_id) REFERENCES rooms(id,owner_id)
);
CREATE UNIQUE INDEX one_final ON reviews(room_id) WHERE status='final';
CREATE TABLE review_evidence (
 room_id uuid NOT NULL, version int NOT NULL, dimension text NOT NULL, event_id uuid NOT NULL,
 PRIMARY KEY(room_id,version,dimension,event_id), FOREIGN KEY(room_id,version) REFERENCES reviews,
 FOREIGN KEY(room_id,event_id) REFERENCES room_events(room_id,id)
);
CREATE TABLE draft_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), draft_id uuid NOT NULL REFERENCES ai_drafts,
 reviewer_id uuid NOT NULL REFERENCES users, action text NOT NULL CHECK(action IN ('accept','edit','dismiss')),
 replacement text, created_at timestamptz NOT NULL DEFAULT now(), CHECK((action='edit')=(replacement IS NOT NULL))
);
CREATE TABLE outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid REFERENCES submissions, draft_id uuid REFERENCES ai_drafts,
 validation_id uuid REFERENCES validations,
 available_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz, deliveries int NOT NULL DEFAULT 0 CHECK(deliveries>=0),
 CHECK(num_nonnulls(submission_id,draft_id,validation_id)=1)
);
CREATE INDEX dispatch_due ON outbox(available_at,id) WHERE delivered_at IS NULL;
CREATE INDEX dispatch_submission ON outbox(submission_id);
CREATE INDEX dispatch_draft ON outbox(draft_id);
CREATE INDEX dispatch_validation ON outbox(validation_id);
COMMIT;
