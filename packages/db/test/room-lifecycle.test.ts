import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import * as Y from "yjs";
import { createApi } from "../../../apps/api/src/app.ts";
import { registerSessionRoutes } from "../../../apps/api/src/auth.ts";
import { registerInvitationRoutes } from "../../../apps/api/src/invitations.ts";
import { startRoomExpirySweep } from "../../../apps/api/src/room-expiry.ts";
import { registerRoomRoutes } from "../../../apps/api/src/rooms.ts";
import { fixtureCredential } from "../../../scripts/auth-fixtures.ts";
import { startAuthTestStack } from "../../../scripts/auth-stack.ts";
import {
  roomProblemSchema,
  type Identity,
  type Invite,
  type Room,
  type RoomProblem,
} from "../../contracts/src/index.ts";
import { appendRoomEdit, createPool } from "../src/index.ts";
import { createInvitationStore } from "../src/invitations.ts";
import { createRoomStore } from "../src/rooms.ts";
import { createSessionStore } from "../src/sessions.ts";

type Login = { identity: Identity; cookie: string };
const base = "/v1/rooms";
const roomPath = (room: Room) => `${base}/${room.id}`;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

test("Feature 08 acceptance on disposable PostgreSQL", async (t) => {
  const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
  assert.deepEqual(roomProblemSchema, contract.components.schemas.Problem);
  const { pool, origin, admin, resources, env } = await startAuthTestStack(t);
  const password = randomBytes(32).toString("hex");
  admin(`ALTER ROLE trestel_room PASSWORD '${password}';\n`);
  const editor = createPool({
    host: "127.0.0.1",
    port: Number(env.TRESTEL_PG_PORT),
    user: "trestel_room",
    database: "trestel",
    password,
  });
  resources.push(() => editor.end());

  let now = Date.now();
  let beforeTransition: (() => Promise<void>) | undefined;
  const clock = async () => new Date(now);
  const rooms = createRoomStore(pool, async () => {
    await beforeTransition?.();
    return clock();
  });
  const app = createApi(async () => true);
  resources.push(() => app.close());
  const sessions = createSessionStore(pool);
  registerSessionRoutes(app, sessions, origin);
  registerRoomRoutes(app, rooms, sessions, origin);
  registerInvitationRoutes(app, createInvitationStore(pool), sessions, origin);

  function identity(response: Awaited<ReturnType<typeof app.inject>>, status: number): Login {
    assert.equal(response.statusCode, status);
    const header = response.headers["set-cookie"];
    const cookie = typeof header === "string" ? header.split(";")[0] : undefined;
    assert.ok(cookie);
    return { identity: response.json<Identity>(), cookie };
  }
  async function signIn(alias: string) {
    return identity(
      await app.inject({
        method: "POST",
        url: "/v1/session",
        headers: { origin },
        payload: { credential: fixtureCredential("owner", alias, env) },
      }),
      200,
    );
  }
  const get = (login: Login, url: string) => app.inject({ url, headers: { cookie: login.cookie } });
  const post = (login: Login, url: string, payload?: object, extra?: Record<string, string>) =>
    app.inject({
      method: "POST",
      url,
      ...(payload && { payload }),
      headers: {
        origin,
        cookie: login.cookie,
        "x-csrf-token": login.identity.csrfToken,
        ...extra,
      },
    });

  const owner = await signIn("Lifecycle-owner");
  const stranger = await signIn("Other-lifecycle-owner");
  execFileSync("pnpm", ["db:seed", "--owner-alias", owner.identity.alias], {
    env,
    stdio: "ignore",
  });
  const versionId =
    admin(`UPDATE trestel.assessment_versions SET constraints = 'Use at most 100,000 elements.'
    WHERE owner_id = '${owner.identity.userId}' RETURNING id;\n`);
  assert.match(versionId, /^[0-9a-f-]{36}$/);

  async function lobby() {
    const response = await post(owner, base, { versionId });
    assert.equal(response.statusCode, 201);
    return response.json<Room>();
  }
  async function join(room: Room) {
    const issued = await post(owner, `${roomPath(room)}/invites`);
    assert.equal(issued.statusCode, 201);
    return identity(
      await app.inject({
        method: "POST",
        url: "/v1/invites/redeem",
        headers: { origin },
        payload: {
          token: issued.json<Invite>().token,
          alias: "Lifecycle candidate",
          aiAllowed: false,
        },
      }),
      201,
    );
  }
  async function transition(room: Room, action: "start" | "end") {
    const response = await post(owner, `${roomPath(room)}/${action}`);
    assert.equal(response.statusCode, 200, response.body);
    assert.ok(typeof response.headers.date === "string");
    return response.json<Room>();
  }
  async function problem(user: Login, room: Room) {
    const response = await get(user, `${roomPath(room)}/problem`);
    assert.equal(response.statusCode, 200, response.body);
    assert.doesNotMatch(
      response.body,
      /referenceSource|PRIVATE_REFERENCE_CANARY|12345|y_state|update_bytes/,
    );
    return response.json<RoomProblem>();
  }

  const room = await lobby();
  let candidate: Login;
  let initial: RoomProblem;
  await t.test("deny early, unauthorized and invalid transitions", async () => {
    const path = roomPath(room);
    assert.equal((await get(owner, `${path}/problem`)).statusCode, 404);
    assert.equal((await post(owner, `${path}/start`)).statusCode, 409);
    assert.equal((await post(owner, `${path}/end`)).statusCode, 409);
    assert.equal((await post(stranger, `${path}/start`)).statusCode, 404);
    assert.equal(
      (
        await post(owner, `${path}/start`, undefined, {
          origin: "https://example.test",
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await post(owner, `${path}/start`, undefined, { "x-csrf-token": "" })).statusCode,
      403,
    );
    assert.equal((await post(owner, `${path}/start`, { durationMin: 60 })).statusCode, 400);
    candidate = await join(room);
    assert.equal((await get(candidate, `${path}/problem`)).statusCode, 404);
    assert.equal((await post(candidate, `${path}/start`)).statusCode, 403);
    assert.equal((await post(candidate, `${path}/end`)).statusCode, 403);
  });
  await t.test("one Start and a decodable snapshot under concurrent retries", async () => {
    const [first, retry] = await Promise.all([
      transition(room, "start"),
      transition(room, "start"),
    ]);
    assert.deepEqual(first, retry);
    assert.equal(first.startedAt, new Date(now).toISOString());
    assert.equal(first.endsAt, new Date(now + first.durationMin * 60_000).toISOString());
    assert.equal(first.state, "live");
    initial = await problem(owner, room);
    assert.deepEqual(await problem(candidate, room), initial);
    assert.equal(initial.constraints, "Use at most 100,000 elements.");
    assert.equal(initial.examples.length, 2);
    assert.equal(initial.hiddenCount, 4);
    assert.equal(initial.finalSource, undefined);
    assert.equal((await get(stranger, `${roomPath(room)}/problem`)).statusCode, 404);
    const snapshot = await pool.query<{ y_state: Buffer; sha256: string }>(
      "SELECT y_state, sha256 FROM trestel.snapshots WHERE room_id=$1",
      [room.id],
    );
    assert.equal(snapshot.rowCount, 1);
    const [saved] = snapshot.rows;
    assert.ok(saved);
    const doc = new Y.Doc();
    const code = doc.getText("code");
    Y.applyUpdate(doc, saved.y_state);
    assert.deepEqual([...doc.share.keys()], ["code"]);
    assert.equal(code.toString(), initial.starter);
    assert.equal(saved.sha256, hash(code.toString()));
    doc.destroy();
  });

  async function editSuffix(room: Room, suffix: string) {
    const {
      rows: [snapshot],
    } = await pool.query<{ y_state: Buffer }>(
      "SELECT y_state FROM trestel.snapshots WHERE room_id = $1 ORDER BY seq LIMIT 1",
      [room.id],
    );
    assert.ok(snapshot);
    const doc = new Y.Doc();
    const code = doc.getText("code");
    Y.applyUpdate(doc, snapshot.y_state);
    const vector = Y.encodeStateVector(doc);
    code.insert(code.length, suffix);
    const update = Buffer.from(Y.encodeStateAsUpdate(doc, vector));
    doc.destroy();
    return update;
  }

  await t.test("an edit that gets the lock first is committed and frozen by End", async () => {
    const before = "\n// accepted edit";
    const update = await editSuffix(room, before);
    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const edit = {
      roomId: room.id,
      userId: candidate.identity.userId,
      requestId: randomUUID(),
      update,
    };
    const accepting = appendRoomEdit(editor, edit, async () => {
      reached.resolve();
      await release.promise;
      return clock();
    });
    await Promise.race([
      reached.promise,
      accepting.then(() => assert.fail("Edit did not lock the room.")),
    ]);
    const closing = transition(room, "end");
    release.resolve();
    assert.equal(await accepting, "3");
    const ended = await closing;
    assert.deepEqual(await transition(room, "end"), ended);
    assert.equal((await post(owner, `${roomPath(room)}/start`)).statusCode, 409);
    assert.equal(
      await appendRoomEdit(editor, { ...edit, requestId: randomUUID() }, clock),
      undefined,
    );
    const final = await problem(candidate, room);
    assert.equal(final.starter, initial.starter);
    assert.equal(final.finalSource, initial.starter + before);
    assert.deepEqual(await problem(owner, room), final);
    assert.equal(
      admin(
        `SELECT string_agg(kind, ',' ORDER BY seq) FROM trestel.room_events WHERE room_id='${room.id}';\n`,
      ),
      "consent,start,edit,end",
    );
    const snapshots = await pool.query<{ seq: string; sha256: string }>(
      "SELECT seq, sha256 FROM trestel.snapshots WHERE room_id=$1 ORDER BY seq",
      [room.id],
    );
    assert.deepEqual(snapshots.rows, [
      { seq: "2", sha256: hash(initial.starter) },
      { seq: "4", sha256: hash(initial.starter + before) },
    ]);
  });

  await t.test("an edit racing behind End cannot commit", async () => {
    const next = await lobby();
    const guest = await join(next);
    await transition(next, "start");
    assert.equal((await get(candidate, `${roomPath(next)}/problem`)).statusCode, 404);
    const update = await editSuffix(next, "\n// denied edit");
    const reached = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    beforeTransition = async () => {
      reached.resolve();
      await release.promise;
    };
    const closing = transition(next, "end");
    await Promise.race([
      reached.promise,
      closing.then(() => assert.fail("End did not lock the room.")),
    ]);
    const denied = appendRoomEdit(
      editor,
      {
        roomId: next.id,
        userId: guest.identity.userId,
        requestId: randomUUID(),
        update,
      },
      clock,
    );
    release.resolve();
    beforeTransition = undefined;
    assert.equal((await closing).state, "ended");
    assert.equal(await denied, undefined);
    assert.equal((await problem(guest, next)).finalSource, initial.starter);
  });

  await t.test(
    "an expired room rejects edits before cleanup and a new sweep closes it",
    async () => {
      const next = await lobby();
      const guest = await join(next);
      const live = await transition(next, "start");
      assert.ok(live.endsAt);
      now = Date.parse(live.endsAt);
      const update = await editSuffix(next, "\n// too late");
      assert.equal(
        await appendRoomEdit(
          editor,
          {
            roomId: next.id,
            userId: guest.identity.userId,
            requestId: randomUUID(),
            update,
          },
          clock,
        ),
        undefined,
      );
      assert.equal((await get(guest, roomPath(next))).json<Room>().state, "live");
      now += 30_000;
      const restarted = createRoomStore(pool, clock);
      let failed = false;
      const stop = startRoomExpirySweep(restarted, () => {
        failed = true;
      });
      try {
        for (let tries = 0; tries < 100; tries += 1) {
          if ((await get(guest, roomPath(next))).json<Room>().state === "ended") break;
          await delay(25);
        }
        const ended = (await get(guest, roomPath(next))).json<Room>();
        assert.equal(failed, false);
        assert.equal(ended.state, "ended");
        assert.equal(ended.endedAt, live.endsAt);
      } finally {
        await stop();
      }
      assert.equal(await createRoomStore(pool, clock).expireNext(), false);
      assert.equal(
        admin(
          `SELECT count(*) FROM trestel.room_events WHERE room_id='${next.id}' AND kind='end' AND actor_id IS NULL;\n`,
        ),
        "1",
      );
      assert.equal((await problem(guest, next)).finalSource, initial.starter);
    },
  );

  await t.test("two-browser lifecycle over local HTTPS", () => {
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
        "lifecycle.playwright.config.ts",
      ],
      { env: { ...env, TRESTEL_WEB_ORIGIN: origin }, stdio: "inherit" },
    );
  });
});
