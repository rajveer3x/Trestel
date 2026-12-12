GRANT SELECT (id, room_id, token_hash, expires_at, redeemed_at, revoked_at),
  INSERT (room_id, token_hash, expires_at), UPDATE (redeemed_at, revoked_at)
  ON invites TO trestel_app;
GRANT INSERT (subject, role, alias) ON users TO trestel_app;
GRANT INSERT (room_id) ON sessions TO trestel_app;
GRANT UPDATE (next_seq, deleted_at, purge_at) ON rooms TO trestel_app;
GRANT SELECT (next_seq) ON rooms TO trestel_app;
GRANT INSERT (ai_allowed), UPDATE (ai_allowed) ON participants TO trestel_app;
GRANT INSERT (room_id, seq, actor_id, kind, visibility, payload) ON room_events TO trestel_app;

CREATE POLICY app_consent_events ON room_events FOR INSERT TO trestel_app
  WITH CHECK (
    kind = 'consent' AND visibility = 'shared'
    AND jsonb_typeof(payload->'aiAllowed') = 'boolean'
    AND payload = jsonb_build_object('aiAllowed', payload->'aiAllowed')
    AND EXISTS (SELECT FROM participants p WHERE p.room_id = room_events.room_id
      AND p.user_id = room_events.actor_id AND p.role = 'candidate')
  );

CREATE OR REPLACE VIEW copilot_room_consent AS
SELECT p.room_id, p.ai_allowed FROM participants p JOIN rooms r ON r.id = p.room_id
WHERE p.role = 'candidate' AND r.deleted_at IS NULL;
