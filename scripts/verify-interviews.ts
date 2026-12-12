import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createApi } from "../apps/api/src/app.ts";
import { registerAssessmentRoutes } from "../apps/api/src/assessments.ts";
import { registerSessionRoutes } from "../apps/api/src/auth.ts";
import { registerRoomRoutes } from "../apps/api/src/rooms.ts";
import {
  newRoomSchema,
  roomPageSchema,
  roomSchema,
  type Assessment,
  type Identity,
  type Room,
  type RoomPage,
  type Version,
  type Page,
} from "../packages/contracts/src/index.ts";
import { createAssessmentStore } from "../packages/db/src/assessments.ts";
import { createRoomStore } from "../packages/db/src/rooms.ts";
import { createSessionStore } from "../packages/db/src/sessions.ts";
import { fixtureCredential } from "./auth-fixtures.ts";
import { startAuthTestStack } from "./auth-stack.ts";

const base = "/v1/rooms";
const assessments = "/v1/assessments";

test("Feature 06 acceptance on disposable PostgreSQL", async (t) => {
  const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
  assert.deepEqual(newRoomSchema, contract.components.schemas.NewRoom);
  assert.deepEqual(roomSchema, contract.components.schemas.Room);
  const page = structuredClone(contract.components.schemas.RoomPage);
  page.properties.items.items = contract.components.schemas.Room;
  assert.deepEqual(roomPageSchema, page);
  const ajv = new Ajv2020({ validateFormats: false });
  const roomShape = ajv.compile(roomSchema);
  const pageShape = ajv.compile(roomPageSchema);

  const { env, origin, admin, pool, resources } = await startAuthTestStack(t);
  const app = createApi(() => Promise.resolve(true));
  resources.push(() => app.close());
  const sessions = createSessionStore(pool);
  registerSessionRoutes(app, sessions, origin);
  registerAssessmentRoutes(app, createAssessmentStore(pool), sessions, origin);
  registerRoomRoutes(app, createRoomStore(pool), sessions, origin);

  async function signIn(role: "owner" | "operator", alias: string) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/session",
      headers: { origin },
      payload: { credential: fixtureCredential(role, alias, env) },
    });
    assert.equal(response.statusCode, 200);
    const cookie = String(response.headers["set-cookie"]).split(";")[0] ?? "";
    assert.ok(cookie.startsWith("__Host-trestel="));
    const identity = response.json<Identity>();
    const headers = { origin, cookie, "x-csrf-token": identity.csrfToken };
    return {
      identity,
      cookie,
      get: (url: string) => app.inject({ method: "GET", url, headers: { cookie } }),
      write: (method: "POST" | "PUT", url: string, payload: object, key?: string) =>
        app.inject({
          method,
          url,
          headers: { ...headers, ...(key && { "idempotency-key": key }) },
          payload,
        }),
    };
  }
  function seed(alias: string) {
    return execFileSync("pnpm", ["db:seed", "--owner-alias", alias], { env, encoding: "utf8" });
  }
  const owner = await signIn("owner", "Interview-owner");
  const second = await signIn("owner", "Interview-second");
  const operator = await signIn("operator", "Interview-operator");

  assert.match(seed("Interview-owner"), /version 1 is available/);
  assert.match(seed("Interview-owner"), /version 1 is available/);
  assert.match(seed("Interview-second"), /version 1 is available/);
  const draft = (await owner.get(assessments)).json<Page<Assessment>>().items[0];
  const otherDraft = (await second.get(assessments)).json<Page<Assessment>>().items[0];
  assert.ok(draft && otherDraft);
  const readVersions = async (user: typeof owner, id: string) =>
    (await user.get(`${assessments}/${id}/versions`)).json<Page<Version>>().items;
  const versions = await readVersions(owner, draft.id);
  const version = versions[0];
  const foreignVersion = (await readVersions(second, otherDraft.id))[0];
  assert.ok(version && foreignVersion);
  assert.equal(versions.length, 1);
  assert.equal(version.number, 1);
  assert.notEqual(version.versionId, foreignVersion.versionId);
  const newRoom = { versionId: version.versionId };
  let roomId = "";

  await t.test(
    "room creation is atomic, persists across owner sessions and pins the publication",
    async () => {
      const key = randomUUID();
      const create = () => owner.write("POST", base, newRoom, key);
      const results = await Promise.all([create(), create()]);
      for (const response of results) {
        assert.equal(response.statusCode, 201, response.body);
        assert.ok(roomShape(response.json()));
      }
      const created = results[0]?.json<Room>();
      assert.ok(created);
      roomId = created.id;
      assert.equal(results[1]?.json<Room>().id, roomId);
      assert.deepEqual(
        {
          state: created.state,
          title: created.title,
          versionId: created.versionId,
          duration: created.durationMin,
          versionNumber: created.versionNumber,
          language: created.language,
          guestJoined: created.guestJoined,
        },
        {
          state: "lobby",
          title: "First occurrence",
          versionId: version.versionId,
          duration: 30,
          versionNumber: 1,
          language: "javascript",
          guestJoined: false,
        },
      );
      const fresh = await signIn("owner", "Interview-owner");
      const list = await fresh.get(`${base}?creationKey=${key}`);
      assert.ok(pageShape(list.json()));
      assert.deepEqual(
        list.json().items.map(({ id }: Room) => id),
        [roomId],
      );
      assert.deepEqual((await fresh.get(`${base}/${roomId}`)).json(), created);
      assert.equal(
        admin(`SELECT count(*) FROM trestel.participants
      WHERE room_id = '${roomId}' AND user_id = '${owner.identity.userId}' AND role = 'owner';\n`),
        "1",
      );

      const updated = await owner.write("PUT", `${assessments}/${draft.id}`, {
        editVersion: draft.editVersion,
        content: { ...draft.content, title: "Draft title only", durationMin: 45 },
      });
      assert.equal(updated.statusCode, 200);
      seed("Interview-owner");
      assert.deepEqual((await owner.get(`${base}/${roomId}`)).json(), created);
      assert.deepEqual(await readVersions(owner, draft.id), versions);
      assert.equal(
        (await owner.get(`${assessments}/${draft.id}`)).json().content.title,
        "Draft title only",
      );
      const nextPublication = randomUUID();
      admin(`INSERT INTO trestel.assessment_versions
        (id, assessment_id, owner_id, number, language, title, prompt, starter, duration_min, rubric, limits, image_digest)
        SELECT '${nextPublication}', assessment_id, owner_id, 2, language, title, prompt, starter,
          duration_min, rubric, limits, image_digest
        FROM trestel.assessment_versions WHERE id = '${version.versionId}';\n`);
      const conflict = await owner.write("POST", base, { versionId: nextPublication }, key);
      assert.equal(conflict.statusCode, 409);
      assert.equal(conflict.json().code, "key_conflict");
    },
  );

  await t.test(
    "failed participant insertion rolls back the room and permits the same-key retry",
    async () => {
      const key = randomUUID();
      admin(`ALTER TABLE trestel.participants ADD CONSTRAINT test_owner_failure
      CHECK (user_id <> '${owner.identity.userId}') NOT VALID;\n`);
      try {
        assert.equal((await owner.write("POST", base, newRoom, key)).statusCode, 503);
        assert.deepEqual((await owner.get(`${base}?creationKey=${key}`)).json(), { items: [] });
      } finally {
        admin("ALTER TABLE trestel.participants DROP CONSTRAINT test_owner_failure;\n");
      }
      assert.equal((await owner.write("POST", base, newRoom, key)).statusCode, 201);
    },
  );

  await t.test(
    "owner and filter-bound cursors page equal timestamps without skips or repeats",
    async () => {
      const a = await owner.write("POST", base, newRoom);
      const b = await owner.write("POST", base, newRoom);
      assert.equal(a.statusCode, 201);
      assert.equal(b.statusCode, 201);
      admin(`UPDATE trestel.rooms SET created_at = '2026-12-12 00:00:00.123456+00'
      WHERE owner_id = '${owner.identity.userId}';\n`);
      const expected =
        admin(`SELECT id FROM trestel.rooms WHERE owner_id = '${owner.identity.userId}'
      ORDER BY created_at DESC, id DESC;\n`).split("\n");
      const read = async (cursor?: string) =>
        (
          await owner.get(`${base}?limit=1&state=lobby${cursor ? `&cursor=${cursor}` : ""}`)
        ).json<RoomPage>();
      const first = await read();
      const cursor = first.nextCursor;
      assert.ok(cursor);
      assert.equal((await owner.get(`${base}?state=live&cursor=${cursor}`)).statusCode, 400);
      assert.equal((await second.get(`${base}?state=lobby&cursor=${cursor}`)).statusCode, 400);
      assert.deepEqual((await owner.get(`${base}?state=ended`)).json(), { items: [] });
      const ids = first.items.map(({ id }) => id);
      let current = cursor as string | undefined;
      for (let remaining = expected.length; current && remaining > 0; remaining--) {
        const result = await read(current);
        assert.ok(pageShape(result));
        ids.push(...result.items.map(({ id }) => id));
        current = result.nextCursor;
      }
      assert.equal(current, undefined);
      assert.deepEqual(ids, expected);
    },
  );

  await t.test(
    "foreign, draft and missing IDs are hidden and operator creation is denied",
    async () => {
      assert.equal((await second.get(`${base}/${roomId}`)).statusCode, 404);
      assert.deepEqual((await second.get(base)).json(), { items: [] });
      for (const id of [draft.id, foreignVersion.versionId, randomUUID()]) {
        assert.equal((await owner.write("POST", base, { versionId: id })).statusCode, 404);
      }
      const blocked = await operator.write("POST", base, newRoom);
      assert.equal(blocked.statusCode, 403);
      assert.equal((await operator.get(base)).statusCode, 403);
      assert.equal((await app.inject({ method: "GET", url: base })).statusCode, 401);
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url: base,
            headers: { origin, cookie: owner.cookie },
            payload: newRoom,
          })
        ).statusCode,
        403,
      );
      assert.equal(
        (await owner.write("POST", base, { ...newRoom, ownerId: second.identity.userId }))
          .statusCode,
        400,
      );
    },
  );

  await t.test(
    "guest membership comes from the room and review status remains owner-only",
    async () => {
      const guest = randomUUID();
      const secret = randomBytes(32).toString("base64url");
      const hash = createHash("sha256").update(secret).digest("hex");
      admin(`INSERT INTO trestel.users (id, subject, alias, role)
      VALUES ('${guest}', 'test:${guest}', 'Sample candidate', 'candidate');
      INSERT INTO trestel.participants (room_id, user_id, role, ai_allowed)
      VALUES ('${roomId}', '${guest}', 'candidate', true);
      INSERT INTO trestel.sessions (user_id, room_id, secret_hash, expires_at)
      VALUES ('${guest}', '${roomId}', decode('${hash}', 'hex'), now() + interval '1 hour');
      INSERT INTO trestel.reviews (room_id, version, owner_id, status, dimensions, gap)
      VALUES ('${roomId}', 1, '${owner.identity.userId}', 'draft', '[]', 'PRIVATE_REVIEW_CANARY');\n`);
      const ownerView = (await owner.get(`${base}/${roomId}`)).json<Room>();
      assert.equal(ownerView.guestJoined, true);
      assert.equal(ownerView.aiAllowed, true);
      assert.equal(ownerView.reviewStatus, "draft");
      const headers = { cookie: `__Host-trestel=${secret}` };
      const candidate = await app.inject({ url: `${base}/${roomId}`, headers });
      assert.equal(candidate.statusCode, 200);
      assert.ok(roomShape(candidate.json()));
      assert.doesNotMatch(
        candidate.body,
        /reviewStatus|PRIVATE_REVIEW|prompt|starter|dimensions|hidden/,
      );
      assert.equal(candidate.json().guestJoined, true);
      const another = (await owner.get(base))
        .json<RoomPage>()
        .items.find(({ id }) => id !== roomId);
      assert.ok(another);
      assert.equal((await app.inject({ url: `${base}/${another.id}`, headers })).statusCode, 404);
      assert.equal((await app.inject({ url: base, headers })).statusCode, 403);
      await assert.rejects(pool.query("SELECT dimensions FROM trestel.reviews"), { code: "42501" });
      await assert.rejects(pool.query("UPDATE trestel.rooms SET version_id = version_id"), {
        code: "42501",
      });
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
        "interview.playwright.config.ts",
      ],
      {
        env: {
          ...env,
          TRESTEL_WEB_ORIGIN: origin,
          TRESTEL_TEST_GUEST_ROOM: roomId,
          TRESTEL_TEST_PUBLICATION: version.versionId,
        },
        stdio: "inherit",
      },
    );
  });
});
