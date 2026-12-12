ALTER TABLE rooms ADD COLUMN creation_key uuid;
CREATE UNIQUE INDEX rooms_creation_key ON rooms(owner_id, creation_key) WHERE creation_key IS NOT NULL;

GRANT SELECT (created_at, started_at, ends_at, ended_at, creation_key),
  INSERT (owner_id, version_id, creation_key) ON rooms TO trestel_app;
GRANT INSERT (room_id, user_id, role) ON participants TO trestel_app;
GRANT SELECT (ai_allowed) ON participants TO trestel_app;
GRANT SELECT (title, duration_min, language) ON assessment_versions TO trestel_app;
GRANT SELECT (room_id, owner_id, version, status) ON reviews TO trestel_app;
