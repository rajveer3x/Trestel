-- Install a private copy of the reviewed publication for a provisioned local owner.
SELECT NOT EXISTS (
  SELECT FROM users WHERE subject = :'ownerSubject' AND role = 'owner'
) AS missing_owner \gset
\if :missing_owner
  DO $$ BEGIN RAISE EXCEPTION 'Local owner does not exist' USING ERRCODE = 'P0203'; END $$;
\endif

SELECT id AS target_owner, 'first-occurrence:owner:' || id AS target_seed
FROM users WHERE subject = :'ownerSubject' AND role = 'owner' \gset
SELECT NOT EXISTS (SELECT FROM seed_ledger WHERE name = :'target_seed') AS missing_copy \gset
\if :missing_copy
  INSERT INTO assessments (owner_id, title, draft)
  SELECT :'target_owner', v.title, jsonb_build_object(
    'title', v.title, 'prompt', v.prompt, 'starter', v.starter,
    'referenceSource', '', 'durationMin', v.duration_min, 'rubric', v.rubric,
    'cases', (SELECT jsonb_agg(jsonb_build_object(
      'visibility', 'public', 'input', e.input::text, 'expected', e.expected::text
    ) ORDER BY e.ordinal) FROM public_examples e WHERE e.version_id = v.id)
  )
  FROM assessment_versions v WHERE v.id = :'versionId'
  RETURNING id AS target_assessment \gset

  INSERT INTO assessment_versions (
    assessment_id, owner_id, number, language, title, prompt, starter, duration_min, rubric, limits, image_digest
  )
  SELECT :'target_assessment', :'target_owner', number, language, title, prompt, starter,
    duration_min, rubric, limits, image_digest
  FROM assessment_versions WHERE id = :'versionId'
  RETURNING id AS target_version \gset

  INSERT INTO test_cases (version_id, ordinal, visibility, input, expected)
  SELECT :'target_version', ordinal, visibility, input, expected
  FROM test_cases WHERE version_id = :'versionId';

  INSERT INTO seed_ledger (name, seed_version, version_id)
  VALUES (:'target_seed', :'seedVersion', :'target_version');
\endif
