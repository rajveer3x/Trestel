SELECT EXISTS (SELECT FROM seed_ledger WHERE name = 'first-occurrence') AS seeded \gset
\if :seeded
  SELECT 1 / (EXISTS (
    SELECT FROM seed_ledger WHERE name = 'first-occurrence'
      AND seed_version = :'seedVersion'::int AND version_id = :'versionId'::uuid
  ))::int;
\else
  INSERT INTO users (id, subject, role, alias) VALUES
    (:'ownerId', 'seed:first-owner', 'owner', 'Sample Owner'),
    (:'secondOwnerId', 'seed:second-owner', 'owner', 'Second Sample Owner'),
    (:'operatorId', 'seed:operator', 'operator', 'Sample Operator');

  SELECT
    'First occurrence' AS title,
    $prompt$Given a sorted integer array and an integer target, return the zero-based index of the first occurrence of the target, or -1 if it is absent. Duplicates and empty arrays are allowed. The array contains at most 100,000 elements. Aim for O(log n) time. Read a single JSON object with keys values and target from stdin and write exactly one JSON integer to stdout.$prompt$ AS prompt,
    $javascript$function firstOccurrence(values, target) {
    // Implement the search.
    return -1;
  }

  const { values, target } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  process.stdout.write(JSON.stringify(firstOccurrence(values, target)) + "\n");
$javascript$ AS starter,
    '[
      {"dimension":"correctness","demonstrated":"Returns the first matching index and -1 for missing targets.","strong":"Handles boundaries, long duplicate runs and empty input consistently."},
      {"dimension":"termination","demonstrated":"Explains how each iteration shrinks the remaining range.","strong":"States and maintains an invariant that proves progress and the final result."},
      {"dimension":"complexity","demonstrated":"Explains logarithmic time and constant extra space for the search.","strong":"Distinguishes search cost from parsing and motivates each bound."},
      {"dimension":"testing","demonstrated":"Checks duplicates, absence and an empty array.","strong":"Designs boundary tests that reveal off-by-one and non-progress bugs."}
    ]' AS rubric
  \gset

  INSERT INTO assessments (id, owner_id, title, draft)
  VALUES (:'assessmentId', :'ownerId', :'title', jsonb_build_object(
    'title', :'title', 'prompt', :'prompt', 'starter', :'starter',
    'referenceSource', '', 'durationMin', 30, 'rubric', :'rubric'::jsonb,
    'cases', '[
      {"visibility":"public","input":"{\"values\":[1,2,2,4],\"target\":2}","expected":"1"},
      {"visibility":"public","input":"{\"values\":[1,3],\"target\":2}","expected":"-1"}
    ]'::jsonb
  ));

  INSERT INTO assessment_versions
    (id, assessment_id, owner_id, number, language, title, prompt, starter, duration_min, rubric, limits, image_digest)
  VALUES (:'versionId', :'assessmentId', :'ownerId', 1, 'javascript', :'title', :'prompt', :'starter', 30,
    :'rubric'::jsonb, '{"cpuCores":0.5,"memoryMiB":256,"wallMs":2000,"outputBytes":65536}', :'imageDigest');

  INSERT INTO test_cases (version_id, ordinal, visibility, input, expected) VALUES
    (:'versionId', 1, 'public', '{"values":[1,2,2,4],"target":2}', '1'),
    (:'versionId', 2, 'public', '{"values":[1,3],"target":2}', '-1'),
    (:'versionId', 3, 'hidden', '{"values":[],"target":0}', '-1'),
    (:'versionId', 4, 'hidden', '{"values":[42],"target":42}', '0'),
    (:'versionId', 5, 'hidden', '{"values":[-10,-9,-7,-7,-2],"target":-7}', '2');

  INSERT INTO test_cases (version_id, ordinal, visibility, input, expected)
  SELECT :'versionId', 6, 'hidden', jsonb_build_object(
    'values', jsonb_agg(CASE WHEN i < 12345 THEN 0 ELSE 1 END ORDER BY i), 'target', 1
  ), '12345' FROM generate_series(0, 99999) i;

  INSERT INTO seed_ledger (name, seed_version, version_id)
  VALUES ('first-occurrence', :'seedVersion', :'versionId');
\endif
