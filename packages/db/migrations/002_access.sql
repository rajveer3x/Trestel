CREATE TABLE seed_ledger (
  name text PRIMARY KEY,
  seed_version integer NOT NULL CHECK (seed_version > 0),
  version_id uuid NOT NULL REFERENCES assessment_versions,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE VIEW published_problems AS
SELECT id AS version_id, prompt, starter, language, limits,
  (SELECT count(*)::int FROM test_cases WHERE version_id = v.id AND visibility = 'hidden') AS hidden_count
FROM assessment_versions v;

CREATE VIEW shared_room_events WITH (security_barrier = true) AS
SELECT room_id, seq, id, actor_id, kind, client_request_id, payload, update_bytes, created_at
FROM room_events WHERE visibility = 'shared';

CREATE VIEW copilot_room_consent AS
SELECT room_id, ai_allowed FROM participants WHERE role = 'candidate';

GRANT USAGE ON SCHEMA trestel TO trestel_app, trestel_room, trestel_grader, trestel_copilot, trestel_cleanup;

GRANT SELECT ON published_problems, public_examples TO trestel_app;
GRANT SELECT (id, owner_id, version_id, state, deleted_at) ON rooms TO trestel_app;
GRANT SELECT (room_id, user_id, role) ON participants TO trestel_app;

GRANT SELECT (id, state, deleted_at, next_seq) ON rooms TO trestel_room;
GRANT UPDATE (next_seq) ON rooms TO trestel_room;
GRANT SELECT (room_id, user_id) ON participants TO trestel_room;
GRANT SELECT ON shared_room_events TO trestel_room;
GRANT INSERT (room_id, seq, actor_id, kind, visibility, client_request_id, update_bytes)
  ON room_events TO trestel_room;
ALTER TABLE room_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY room_service_edits ON room_events FOR INSERT TO trestel_room
  WITH CHECK (kind = 'edit' AND visibility = 'shared');

GRANT SELECT ON test_cases TO trestel_grader;
GRANT SELECT (id, language, limits, image_digest) ON assessment_versions TO trestel_grader;

GRANT SELECT ON copilot_room_consent TO trestel_copilot;

GRANT SELECT (id, deleted_at, purge_at) ON rooms TO trestel_cleanup;
GRANT SELECT (id, expires_at) ON sessions TO trestel_cleanup;
