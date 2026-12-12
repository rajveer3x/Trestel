-- Run through the local administrator socket. Passwords are provisioned separately.
BEGIN;
SELECT pg_advisory_xact_lock(205043343, 2);
DO $roles$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'trestel_migrator', 'trestel_app', 'trestel_room', 'trestel_grader',
    'trestel_copilot', 'trestel_cleanup'
  ] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I LOGIN', role_name);
    END IF;
  END LOOP;
END
$roles$;
CREATE SCHEMA IF NOT EXISTS trestel AUTHORIZATION trestel_migrator;
REVOKE ALL ON SCHEMA trestel FROM PUBLIC;
COMMIT;
