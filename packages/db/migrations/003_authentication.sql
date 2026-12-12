-- The API can exchange credentials and manage sessions, while provisioning stays local.
GRANT SELECT (id, role, alias) ON users TO trestel_app;
GRANT SELECT (secret_hash, user_id, expires_at, used_at), UPDATE (used_at)
  ON login_credentials TO trestel_app;
GRANT SELECT (id, user_id, room_id, secret_hash, expires_at, revoked_at),
  INSERT (user_id, secret_hash, expires_at), UPDATE (revoked_at)
  ON sessions TO trestel_app;
