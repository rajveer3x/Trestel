GRANT UPDATE (state, started_at, ends_at, ended_at) ON rooms TO trestel_app;
GRANT SELECT (ends_at) ON rooms TO trestel_room;
GRANT SELECT (room_id, seq, update_bytes) ON shared_room_events TO trestel_app;
GRANT SELECT, INSERT ON snapshots TO trestel_app;
ALTER TABLE room_events ALTER COLUMN created_at SET DEFAULT clock_timestamp();

CREATE POLICY app_lifecycle_events ON room_events FOR INSERT TO trestel_app
  WITH CHECK (kind IN ('start', 'end') AND visibility = 'shared' AND payload = '{}'::jsonb
    AND ((kind = 'end' AND actor_id IS NULL) OR EXISTS (
      SELECT FROM rooms r JOIN participants p ON p.room_id = r.id AND p.user_id = r.owner_id
      WHERE r.id = room_events.room_id AND p.user_id = room_events.actor_id AND p.role = 'owner'
    )));

ALTER TABLE assessment_versions ADD COLUMN constraints text CHECK (length(constraints) <= 4000);
CREATE OR REPLACE VIEW published_problems AS
SELECT id AS version_id, prompt, starter, language, limits,
  (SELECT count(*)::int FROM test_cases WHERE version_id = v.id AND visibility = 'hidden') AS hidden_count,
  constraints
FROM assessment_versions v;
