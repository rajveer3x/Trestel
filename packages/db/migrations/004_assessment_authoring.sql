-- The authoring API scopes each operation to the authenticated owner.
GRANT SELECT (id, owner_id, title, draft, edit_version, updated_at),
  INSERT (owner_id, title, draft), UPDATE (title, draft, edit_version, updated_at)
  ON assessments TO trestel_app;
GRANT SELECT (id, assessment_id, owner_id, number, published_at)
  ON assessment_versions TO trestel_app;

CREATE INDEX assessment_version_history
  ON assessment_versions(assessment_id, published_at DESC, id DESC);
