import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createApi } from "../apps/api/src/app.ts";
import { registerAssessmentRoutes } from "../apps/api/src/assessments.ts";
import { registerSessionRoutes } from "../apps/api/src/auth.ts";
import {
  assessmentPageSchema,
  assessmentSchema,
  contentSchema,
  editSchema,
  projectPublicProblem,
  versionPageSchema,
  type Assessment,
  type Content,
  type Identity,
  type Page,
  type Version,
} from "../packages/contracts/src/index.ts";
import { createAssessmentStore } from "../packages/db/src/assessments.ts";
import { readRoomProblem } from "../packages/db/src/index.ts";
import { createSessionStore } from "../packages/db/src/sessions.ts";
import { fixtureCredential } from "./auth-fixtures.ts";
import { startAuthTestStack } from "./auth-stack.ts";

const base = "/v1/assessments";
const content: Content = {
  title: "Count unique values",
  prompt: "<script>throw 'fixture only'</script> Count the distinct values.",
  constraints: "0–100 inclusive.",
  starter: "function count(values) {}",
  referenceSource: "PRIVATE_REFERENCE_CANARY",
  durationMin: 37,
  cases: [
    { visibility: "public", input: ' { "values": [1, 1] } ', expected: " 1 " },
    { visibility: "hidden", input: '"PRIVATE_INPUT_CANARY"', expected: "9007199254740993" },
  ],
  rubric: [
    { dimension: "correctness", demonstrated: "Handles repeats", strong: "Explains correctness" },
    { dimension: "termination", demonstrated: "Finite iteration", strong: "Proves termination" },
    { dimension: "complexity", demonstrated: "Estimates runtime", strong: "Explains memory" },
    { dimension: "testing", demonstrated: "Checks empty input", strong: "Tests extremes" },
  ],
};

test("Feature 05 acceptance on disposable PostgreSQL", async (t) => {
  const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
  function deref(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(deref);
    if (!value || typeof value !== "object") return value;
    if ("$ref" in value && typeof value.$ref === "string") {
      return deref(contract.components.schemas[value.$ref.split("/").at(-1) ?? ""]);
    }
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, deref(child)]));
  }
  for (const [name, schema] of [
    ["Content", contentSchema],
    ["Edit", editSchema],
    ["Assessment", assessmentSchema],
    ["AssessmentPage", assessmentPageSchema],
    ["VersionPage", versionPageSchema],
  ] as const)
    assert.deepEqual(schema, deref(contract.components.schemas[name]));
  const ajv = new Ajv2020({ validateFormats: false });
  const assessmentShape = ajv.compile(assessmentSchema);
  const versionPageShape = ajv.compile(versionPageSchema);

  const { env, origin, admin, pool, resources } = await startAuthTestStack(t);
  const app = createApi(() => Promise.resolve(true));
  resources.push(() => app.close());
  const sessions = createSessionStore(pool);
  registerSessionRoutes(app, sessions, origin);
  const drafts = createAssessmentStore(pool);
  registerAssessmentRoutes(app, drafts, sessions, origin);
  execFileSync("pnpm", ["db:seed"], { env, stdio: "ignore" });

  async function signIn(role: "owner" | "operator", alias: string) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/session",
      headers: { origin },
      payload: {
        credential: fixtureCredential(role, alias, env),
      },
    });
    assert.equal(response.statusCode, 200);
    const cookie = String(response.headers["set-cookie"]).split(";")[0];
    assert.ok(cookie);
    const identity = response.json<Identity>();
    return {
      identity,
      get: (url: string) => app.inject({ method: "GET", url, headers: { cookie } }),
      write: (method: "POST" | "PUT", url: string, payload: object) =>
        app.inject({
          method,
          url,
          headers: { cookie, origin, "x-csrf-token": identity.csrfToken },
          payload,
        }),
      cookie,
    };
  }

  const owner = await signIn("owner", "Assessment-owner");
  const other = await signIn("owner", "Assessment-other");
  const operator = await signIn("operator", "Assessment-operator");
  let saved: Assessment;

  await t.test(
    "all draft fields round-trip, JSON is normalized and malformed edits roll back",
    async () => {
      const response = await owner.write("POST", base, content);
      assert.equal(response.statusCode, 201, response.body);
      assert.ok(assessmentShape(response.json()));
      assert.equal(response.headers["cache-control"], "no-store");
      saved = response.json<Assessment>();
      const expected = {
        ...content,
        cases: [
          { visibility: "public", input: '{"values": [1, 1]}', expected: "1" },
          content.cases[1],
        ],
      };
      assert.deepEqual(saved.content, expected);
      assert.equal(saved.editVersion, 1);
      assert.ok(Number.isFinite(Date.parse(saved.updatedAt ?? "")));
      assert.deepEqual((await owner.get(`${base}/${saved.id}`)).json(), saved);
      assert.equal(
        admin(
          `SELECT jsonb_typeof(draft->'cases'->0->'inputValue') FROM trestel.assessments WHERE id = '${saved.id}';\n`,
        ),
        "object",
      );

      const malformed = {
        ...content,
        cases: [{ visibility: "hidden", input: "{", expected: "null" }],
      };
      const invalid = await owner.write("PUT", `${base}/${saved.id}`, {
        editVersion: 1,
        content: malformed,
      });
      assert.equal(invalid.statusCode, 422);
      assert.equal(invalid.json().code, "invalid_content");
      assert.deepEqual((await owner.get(`${base}/${saved.id}`)).json(), saved);
      assert.equal(
        (await owner.write("POST", base, { ...content, cases: [], rubric: [] })).statusCode,
        201,
      );
      assert.equal(
        (
          await owner.write("POST", base, {
            ...content,
            rubric: [content.rubric[0], content.rubric[0]],
          })
        ).statusCode,
        422,
      );
      assert.equal(
        (await owner.write("POST", base, { ...content, ownerId: other.identity.userId }))
          .statusCode,
        400,
      );
    },
  );

  await t.test(
    "concurrent edits produce one save and one stale_version with owner isolation",
    async () => {
      const url = `${base}/${saved.id}`;
      const results = await Promise.all(
        ["first tab", "second tab"].map((title) =>
          owner.write("PUT", url, { editVersion: 1, content: { ...content, title } }),
        ),
      );
      assert.deepEqual(results.map((response) => response.statusCode).sort(), [200, 409]);
      const winner = results.find((response) => response.statusCode === 200)?.json<Assessment>();
      assert.ok(winner);
      assert.equal(winner.editVersion, 2);
      assert.equal(
        results.find((response) => response.statusCode === 409)?.json().code,
        "stale_version",
      );
      assert.deepEqual((await owner.get(url)).json(), winner);
      assert.equal((await other.get(url)).statusCode, 404);
      assert.equal((await other.write("PUT", url, { editVersion: 2, content })).statusCode, 404);
      assert.equal((await other.get(base)).json().items.length, 0);
      assert.equal((await operator.get(base)).statusCode, 403);
      assert.equal((await operator.get(`${url}/versions`)).statusCode, 403);
      assert.equal((await app.inject(base)).statusCode, 401);
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: base,
            headers: { origin, cookie: owner.cookie },
            payload: content,
          })
        ).statusCode,
        403,
      );
      assert.equal(
        (
          await app.inject({
            method: "GET",
            url,
            headers: { origin: "https://other.invalid", cookie: owner.cookie },
          })
        ).statusCode,
        403,
      );
      assert.equal((await owner.write("POST", `${url}/publish`, {})).statusCode, 404);
    },
  );

  await t.test("owner-scoped cursor pagination and immutable version projections", async () => {
    assert.equal(
      (await owner.write("POST", base, { ...content, title: "Later assessment" })).statusCode,
      201,
    );
    const first = (await owner.get(`${base}?limit=1`)).json<Page<Assessment>>();
    assert.equal(first.items[0]?.content.title, "Later assessment");
    const cursor = first.nextCursor;
    assert.ok(cursor);
    const second = (await owner.get(`${base}?limit=1&cursor=${cursor}`)).json<Page<Assessment>>();
    assert.equal(second.items.length, 1);
    assert.notEqual(second.items[0]?.id, first.items[0]?.id);
    assert.equal((await other.get(`${base}?cursor=${cursor}`)).statusCode, 400);
    assert.equal((await owner.get(`${base}?cursor=${cursor}x`)).statusCode, 400);
    assert.equal((await owner.get(`${base}?limit=101`)).statusCode, 400);

    // Synthetic published versions, created by the isolated database administrator.
    const one = randomUUID();
    const two = randomUUID();
    admin(`INSERT INTO trestel.assessment_versions
      (id, assessment_id, owner_id, number, language, title, prompt, starter, duration_min, rubric, limits, image_digest, published_at)
      SELECT versions.id, '${saved.id}', '${owner.identity.userId}', versions.number,
        v.language, v.title, v.prompt, v.starter, v.duration_min, v.rubric, v.limits, v.image_digest, versions.stamp
      FROM trestel.assessment_versions v JOIN trestel.seed_ledger l ON l.version_id = v.id
      CROSS JOIN (VALUES ('${one}'::uuid, 1, timestamp '2024-01-01'),
        ('${two}'::uuid, 2, timestamp '2024-01-02')) AS versions(id, number, stamp);\n`);
    const url = `${base}/${saved.id}/versions`;
    const page = (await owner.get(`${url}?limit=1`)).json<Page<Version>>();
    assert.ok(versionPageShape(page));
    assert.deepEqual(page.items, [{ versionId: two, number: 2, assessmentId: saved.id }]);
    assert.ok(page.nextCursor);
    const more = (await owner.get(`${url}?cursor=${page.nextCursor}`)).json<Page<Version>>();
    assert.deepEqual(more, { items: [{ versionId: one, number: 1, assessmentId: saved.id }] });
    assert.equal((await other.get(`${url}?cursor=bad`)).statusCode, 404);
    assert.equal(
      (await owner.get(`${base}/${first.items[0]?.id}/versions?cursor=${page.nextCursor}`))
        .statusCode,
      400,
    );
    await assert.rejects(pool.query("UPDATE trestel.assessment_versions SET number = 3"), {
      code: "42501",
    });
    await assert.rejects(pool.query("SELECT expected FROM trestel.test_cases"), { code: "42501" });
  });

  await t.test("UTF-8 limits and public projection omit fixture and source canaries", async () => {
    const oversizedSource = await owner.write("POST", base, {
      ...content,
      starter: "é".repeat(32_769),
    });
    assert.equal(oversizedSource.statusCode, 413);
    const oversizedCase = await owner.write("POST", base, {
      ...content,
      cases: [
        { visibility: "hidden", input: JSON.stringify("é".repeat(1_048_576)), expected: "null" },
      ],
    });
    assert.equal(oversizedCase.statusCode, 413);
    const normalizedOverflow = await owner.write("POST", base, {
      ...content,
      cases: [{ visibility: "public", input: "[1e200000]", expected: "null" }],
    });
    assert.equal(normalizedOverflow.statusCode, 422);

    const preview = projectPublicProblem({
      ...content,
      language: "javascript",
      limits: { cpuCores: 0.5, memoryMiB: 256, wallMs: 2000, outputBytes: 65536 },
    });
    assert.deepEqual(Object.keys(preview).sort(), [
      "constraints",
      "examples",
      "hiddenCount",
      "language",
      "limits",
      "prompt",
      "starter",
    ]);
    assert.doesNotMatch(JSON.stringify(preview), /PRIVATE_|9007199254740993|rubric|visibility/);
  });

  await t.test(
    "the seeded draft and real candidate projection keep their role boundaries",
    async () => {
      const seed = JSON.parse(readFileSync("packages/db/seed/manifest.json", "utf8"));
      const legacy = await drafts.get(seed.ownerId, seed.assessmentId);
      assert.ok(legacy && assessmentShape(legacy));
      assert.equal(legacy.content.cases[0]?.input, '{"values":[1,2,2,4],"target":2}');

      const room = randomUUID();
      const guest = randomUUID();
      const secret = randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(secret).digest("hex");
      admin(`INSERT INTO trestel.users (id, subject, role, alias)
      VALUES ('${guest}', 'test:${guest}', 'candidate', 'Preview candidate');
      INSERT INTO trestel.rooms (id, owner_id, version_id, state, started_at)
      VALUES ('${room}', '${seed.ownerId}', '${seed.versionId}', 'live', now());
      INSERT INTO trestel.participants (room_id, user_id, role) VALUES ('${room}', '${guest}', 'candidate');
      INSERT INTO trestel.sessions (user_id, room_id, secret_hash, expires_at)
      VALUES ('${guest}', '${room}', decode('${hash}', 'hex'), now() + interval '1 hour');\n`);
      const response = await app.inject({
        url: `${base}/${seed.assessmentId}`,
        headers: { cookie: `__Host-trestel=${secret}` },
      });
      assert.equal(response.statusCode, 403);
      const problem = await readRoomProblem(pool, room, guest);
      const shape = ajv.compile(contract.components.schemas.Problem);
      assert.ok(problem && shape(problem));
      assert.equal(problem.hiddenCount, 4);
      assert.equal(problem.examples.length, 2);
      assert.doesNotMatch(JSON.stringify(problem), /12345|referenceSource|rubric/);
    },
  );

  await t.test("HTTPS browser acceptance", () => {
    t.diagnostic(`Browser origin ${origin}`);
    execFileSync(
      "pnpm",
      [
        "--filter",
        "@trestel/web",
        "exec",
        "playwright",
        "test",
        "-c",
        "assessment.playwright.config.ts",
      ],
      { env: { ...env, TRESTEL_WEB_ORIGIN: origin }, stdio: "inherit" },
    );
  });
});
