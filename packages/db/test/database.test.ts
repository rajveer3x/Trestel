import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import manifest from "../seed/manifest.json" with { type: "json" };
import { appendRoomEdit, createPool, readGradingCases, readRoomProblem } from "../src/index.ts";

const sha = "a".repeat(64);

function violation(code: string, constraint?: string) {
  return (error: unknown) => {
    assert.ok(error && typeof error === "object" && "code" in error);
    assert.equal(error.code, code);
    if (constraint) {
      assert.ok("constraint" in error);
      assert.equal(error.constraint, constraint);
    }
    return true;
  };
}

test("Feature 02 on disposable PostgreSQL", async (t) => {
  const project = `trestel-db-${randomUUID()}`;
  const env = {
    ...process.env,
    COMPOSE_PROJECT_NAME: project,
    COMPOSE_FILE: "compose.yaml",
    COMPOSE_ENV_FILES: "/dev/null",
    TRESTEL_PG_PORT: "0",
    POSTGRES_PASSWORD: randomBytes(32).toString("hex"),
  };
  function compose(...args: string[]) {
    return execFileSync("docker", ["compose", "--progress", "quiet", ...args], {
      env,
      encoding: "utf8",
    }).trim();
  }
  function cli(command: string) {
    return execFileSync(process.execPath, ["packages/db/src/cli.ts", command], {
      env,
      encoding: "utf8",
    }).trim();
  }

  const pools: ReturnType<typeof createPool>[] = [];
  t.after(async () => {
    try {
      await Promise.all(pools.map((pool) => pool.end()));
    } finally {
      compose("down", "--volumes");
    }
  });
  compose("up", "-d", "--wait", "--wait-timeout", "60", "postgres");
  const address = compose("port", "postgres", "5432");
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  assert.equal(cli("status"), "7 pending migrations, 0 applied");
  const prematureSeed = spawnSync(process.execPath, ["packages/db/src/cli.ts", "seed"], {
    env,
    encoding: "utf8",
  });
  assert.equal(prematureSeed.status, 1);
  assert.match(prematureSeed.stderr, /Run pnpm db:migrate/);

  assert.match(cli("migrate"), /Applied 001_baseline.sql\nApplied 002_access.sql\nApplied 003_authentication.sql\nApplied 004_assessment_authoring.sql\nApplied 005_interview_workspace.sql\nApplied 006_invitations.sql/);
  assert.equal(cli("seed"), "First occurrence published, seed version 1.");

  const roles = ["migrator", "app", "room", "grader", "copilot", "cleanup"] as const;
  const poolsByRole = Object.fromEntries(
    roles.map((role) => {
      const user = `trestel_${role}`;
      const password = randomBytes(32).toString("hex");
      const admin = spawnSync(
        "docker",
        [
          "compose",
          "exec",
          "-T",
          "postgres",
          "psql",
          "-Xq",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "/var/run/postgresql",
          "-U",
          "postgres",
          "-d",
          "trestel",
        ],
        {
          env,
          input: `ALTER ROLE ${user} PASSWORD '${password}';\n`,
          stdio: ["pipe", "ignore", "ignore"],
        },
      );
      assert.equal(admin.status, 0, `Failed to provision test role ${role}`);
      const pool = createPool({
        host: "127.0.0.1",
        port: Number(address.split(":")[1]),
        database: "trestel",
        user,
        password,
      });
      pools.push(pool);
      return [role, pool] as const;
    }),
  ) as Record<(typeof roles)[number], ReturnType<typeof createPool>>;
  const { migrator, app, room, grader, copilot, cleanup } = poolsByRole;

  await t.test(
    "each identity connects separately and the migration role owns the schema",
    async () => {
      for (const role of roles) {
        const {
          rows: [identity],
        } = await poolsByRole[role].query(
          "SELECT current_user AS name, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser",
        );
        assert.deepEqual(identity, { name: `trestel_${role}`, superuser: false });
      }
      const {
        rows: [owner],
      } = await migrator.query(
        "SELECT nspowner::regrole::text AS owner FROM pg_namespace WHERE nspname = 'trestel'",
      );
      assert.equal(owner.owner, "trestel_migrator");
    },
  );

  const extraUser = randomUUID();
  async function snapshot() {
    return (
      await migrator.query(`
      SELECT (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM trestel.users u) AS users,
        (SELECT jsonb_agg(to_jsonb(v) ORDER BY id) FROM trestel.assessment_versions v) AS versions,
        (SELECT jsonb_agg(to_jsonb(s) ORDER BY name) FROM trestel.seed_ledger s) AS seeds,
        (SELECT jsonb_agg(to_jsonb(m) ORDER BY name) FROM trestel.schema_migrations m) AS migrations,
        (SELECT count(*)::int FROM trestel.assessments) AS assessments,
        (SELECT count(*)::int FROM trestel.test_cases) AS cases
    `)
    ).rows[0];
  }

  await t.test(
    "repeating migration and seed keeps IDs, counts, timestamps and unrelated data",
    async () => {
      await migrator.query(
        "INSERT INTO trestel.users (id,subject,role,alias) VALUES ($1,'test:unrelated','owner','Unrelated')",
        [extraUser],
      );
      const before = await snapshot();
      assert.deepEqual(
        before.users.map((u: { id: string }) => u.id).sort(),
        [extraUser, manifest.ownerId, manifest.secondOwnerId, manifest.operatorId].sort(),
      );
      assert.equal(before.assessments, 1);
      assert.equal(before.versions.length, 1);
      assert.equal(before.versions[0].id, manifest.versionId);
      assert.equal(before.versions[0].number, 1);
      assert.equal(before.versions[0].duration_min, 30);
      assert.equal(before.versions[0].image_digest, manifest.imageDigest);
      assert.equal(before.versions[0].validation_id, null);
      assert.deepEqual(
        before.versions[0].rubric.map((anchor: { dimension: string }) => anchor.dimension),
        ["correctness", "termination", "complexity", "testing"],
      );
      assert.equal(before.seeds[0].seed_version, manifest.seedVersion);
      assert.equal(before.cases, 6);
      assert.equal(cli("migrate"), "Migrations already current.");
      assert.match(cli("seed"), /seed version 1/);
      assert.equal(
        cli("status"),
        "0 pending migrations, 7 applied\n1 published seed, seed version 1",
      );
      assert.deepEqual(await snapshot(), before);
    },
  );

  const candidate = randomUUID();
  await t.test("migration refuses a changed checksum and accepts the restored ledger", async () => {
    const {
      rows: [original],
    } = await migrator.query(
      "SELECT sha256 FROM trestel.schema_migrations WHERE name='001_baseline.sql'",
    );
    await migrator.query(
      "UPDATE trestel.schema_migrations SET sha256=$1 WHERE name='001_baseline.sql'",
      [sha],
    );
    try {
      const result = spawnSync(process.execPath, ["packages/db/src/cli.ts", "migrate"], {
        env,
        encoding: "utf8",
      });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Migration history differs/);
    } finally {
      await migrator.query(
        "UPDATE trestel.schema_migrations SET sha256=$1 WHERE name='001_baseline.sql'",
        [original.sha256],
      );
    }
    assert.match(cli("status"), /^0 pending migrations/);
  });

  const live = randomUUID();
  const foreign = randomUUID();
  const foreignRevision = randomUUID();
  const localRevision = randomUUID();
  await migrator.query(
    "INSERT INTO trestel.users (id,subject,role,alias) VALUES ($1,'test:candidate','candidate','Candidate')",
    [candidate],
  );
  for (const [roomId, revision] of [
    [live, localRevision],
    [foreign, foreignRevision],
  ]) {
    await migrator.query(
      `
      INSERT INTO trestel.rooms (id,owner_id,version_id,state,started_at,ends_at,next_seq)
      VALUES ($1,$2,$3,'live',now(),now() + interval '30 minutes',2)
    `,
      [roomId, manifest.ownerId, manifest.versionId],
    );
    await migrator.query(
      "INSERT INTO trestel.room_events (room_id,seq,kind,visibility) VALUES ($1,1,'checkpoint','shared')",
      [roomId],
    );
    await migrator.query(
      "INSERT INTO trestel.revisions (id,room_id,seq,version_id,source,sha256) VALUES ($1,$2,1,$3,'', $4)",
      [revision, roomId, manifest.versionId, sha],
    );
  }
  await migrator.query(
    "INSERT INTO trestel.participants (room_id,user_id,role) VALUES ($1,$2,'candidate')",
    [live, candidate],
  );
  await migrator.query(
    "INSERT INTO trestel.room_events (room_id,seq,kind,visibility,payload) VALUES ($1,2,'note','owner','{\"private\":true}')",
    [foreign],
  );
  await migrator.query("UPDATE trestel.rooms SET next_seq=3 WHERE id=$1", [foreign]);
  await migrator.query(
    'UPDATE trestel.assessments SET draft = draft || \'{"referenceSource":"PRIVATE_REFERENCE_CANARY"}\' WHERE id = $1',
    [manifest.assessmentId],
  );

  await t.test(
    "public access requires membership and exposes only public cases and the hidden count",
    async () => {
      const problem = await readRoomProblem(app, live, candidate);
      const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
      const validate = new Ajv2020({ formats: { uuid: /^[0-9a-f-]{36}$/ } }).compile(
        contract.components.schemas.Problem,
      );
      assert.ok(validate(problem));
      assert.ok(problem);
      assert.equal(problem.hiddenCount, 4);
      assert.deepEqual(
        problem.examples.map((example) => [
          JSON.parse(example.input),
          JSON.parse(example.expected),
        ]),
        [
          [{ values: [1, 2, 2, 4], target: 2 }, 1],
          [{ values: [1, 3], target: 2 }, -1],
        ],
      );
      assert.doesNotMatch(
        JSON.stringify(problem),
        /PRIVATE_REFERENCE_CANARY|referenceSource|12345/,
      );
      assert.equal(await readRoomProblem(app, foreign, candidate), undefined);
      assert.equal(await readRoomProblem(app, live, manifest.secondOwnerId), undefined);
      assert.deepEqual(
        (await readGradingCases(grader, manifest.versionId, "run")).map((c) => c.ordinal),
        [1, 2],
      );
      const all = await readGradingCases(grader, manifest.versionId, "submit");
      assert.deepEqual(
        all.map((c) => c.expected),
        [1, -1, -1, 0, 2, 12345],
      );
      assert.deepEqual(
        all.slice(2, 5).map((c) => c.input),
        [
          { values: [], target: 0 },
          { values: [42], target: 42 },
          { values: [-10, -9, -7, -7, -2], target: -7 },
        ],
      );
      assert.deepEqual(all[5]?.input, {
        values: Array.from({ length: 100_000 }, (_, i) => Number(i >= 12345)),
        target: 1,
      });
      for (const fixture of all) {
        const { values, target } = fixture.input as { values: number[]; target: number };
        assert.equal(values.indexOf(target), fixture.expected);
      }
    },
  );

  await t.test(
    "runtime grants protect fixtures, drafts, private history and published versions",
    async () => {
      for (const pool of [app, room, grader, copilot, cleanup]) {
        await assert.rejects(
          pool.query("UPDATE trestel.assessment_versions SET number=2"),
          violation("42501"),
        );
        await assert.rejects(
          pool.query("DELETE FROM trestel.assessment_versions"),
          violation("42501"),
        );
        if (pool !== app) {
          await assert.rejects(
            pool.query("SELECT draft FROM trestel.assessments"),
            violation("42501"),
          );
        }
        if (pool !== grader)
          await assert.rejects(
            pool.query("SELECT expected FROM trestel.test_cases"),
            violation("42501"),
          );
      }
      const visible = await room.query(
        "SELECT seq FROM trestel.shared_room_events WHERE room_id = $1",
        [foreign],
      );
      assert.deepEqual(visible.rows, [{ seq: "1" }]);
      await assert.rejects(
        room.query("SELECT payload FROM trestel.room_events"),
        violation("42501"),
      );
      await assert.rejects(
        room.query(
          "INSERT INTO trestel.room_events (room_id,seq,kind,visibility) VALUES ($1,3,'note','owner')",
          [foreign],
        ),
        violation("42501"),
      );
      assert.deepEqual((await copilot.query("SELECT * FROM trestel.copilot_room_consent")).rows, [
        { room_id: live, ai_allowed: false },
      ]);
      await assert.rejects(
        copilot.query("SELECT user_id FROM trestel.participants"),
        violation("42501"),
      );
      assert.equal((await cleanup.query("SELECT id, purge_at FROM trestel.rooms")).rowCount, 2);
      await assert.rejects(cleanup.query("SELECT owner_id FROM trestel.rooms"), violation("42501"));
    },
  );

  await t.test(
    "room transactions serialize sequence allocation and roll back failed writes",
    async () => {
      const edit = {
        roomId: live,
        userId: candidate,
        requestId: randomUUID(),
        update: Buffer.from([0]),
      };
      assert.equal(await appendRoomEdit(room, { ...edit, roomId: foreign }), undefined);
      const sequences = await Promise.all([
        appendRoomEdit(room, edit),
        appendRoomEdit(room, { ...edit, requestId: randomUUID() }),
      ]);
      assert.deepEqual(sequences.sort(), ["2", "3"]);
      await assert.rejects(appendRoomEdit(room, edit), violation("23505"));
      assert.equal(await appendRoomEdit(room, { ...edit, requestId: randomUUID() }), "4");
    },
  );

  await t.test(
    "PostgreSQL rejects a foreign revision, fourth attempt, second final and duplicate outcome",
    async () => {
      function submit(revision: string, key = randomUUID()) {
        return migrator.query(
          `
        INSERT INTO trestel.submissions (room_id,revision_id,actor_id,mode,request_key,request_hash)
        VALUES ($1,$2,$3,'run',$4,$5) RETURNING id
      `,
          [live, revision, candidate, key, sha],
        );
      }
      await assert.rejects(
        submit(foreignRevision),
        violation("23503", "submissions_room_id_revision_id_fkey"),
      );
      const requestKey = randomUUID();
      const concurrent = await Promise.allSettled([
        submit(localRevision, requestKey),
        submit(localRevision, requestKey),
      ]);
      const successes = concurrent.filter((result) => result.status === "fulfilled");
      assert.equal(successes.length, 1);
      const duplicate = concurrent.find((result) => result.status === "rejected");
      assert.ok(duplicate);
      violation("23505", "submissions_room_id_actor_id_request_key_key")(duplicate.reason);
      const submission = successes[0]?.value.rows[0].id;

      function attempt(ordinal: number) {
        return migrator.query(
          "INSERT INTO trestel.attempts (submission_id,ordinal,worker_id,lease_until) VALUES ($1,$2,'test',now()) RETURNING id",
          [submission, ordinal],
        );
      }
      const first = (await attempt(1)).rows[0].id;
      await attempt(2);
      await attempt(3);
      await assert.rejects(attempt(4), violation("23514", "attempts_ordinal_check"));
      const outcome = () =>
        migrator.query(
          `
      INSERT INTO trestel.outcomes (submission_id,attempt_id,verdict,public_results,hidden_total,hidden_passed)
      VALUES ($1,$2,'passed','[]',0,0)
    `,
          [submission, first],
        );
      await outcome();
      await assert.rejects(outcome(), violation("23505", "outcomes_pkey"));

      const finalize = (version: number) =>
        migrator.query(
          "INSERT INTO trestel.reviews (room_id,version,owner_id,status,dimensions) VALUES ($1,$2,$3,'final','[]')",
          [live, version, manifest.ownerId],
        );
      await finalize(1);
      await assert.rejects(finalize(2), violation("23505", "one_final"));
    },
  );
});
