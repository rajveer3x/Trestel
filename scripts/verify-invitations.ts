import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { test } from "node:test";
import { createApi } from "../apps/api/src/app.ts";
import { registerAssessmentRoutes } from "../apps/api/src/assessments.ts";
import { registerSessionRoutes } from "../apps/api/src/auth.ts";
import { registerInvitationRoutes } from "../apps/api/src/invitations.ts";
import { registerRoomRoutes } from "../apps/api/src/rooms.ts";
import {
  consentSchema,
  inviteSchema,
  redeemSchema,
  type Assessment,
  type Identity,
  type Invite,
  type Page,
  type Room,
  type Version,
} from "../packages/contracts/src/index.ts";
import { createAssessmentStore } from "../packages/db/src/assessments.ts";
import { createInvitationStore } from "../packages/db/src/invitations.ts";
import { createRoomStore } from "../packages/db/src/rooms.ts";
import { createSessionStore } from "../packages/db/src/sessions.ts";
import { fixtureCredential } from "./auth-fixtures.ts";
import { startAuthTestStack } from "./auth-stack.ts";

const base = "/v1/rooms";
const exchange = "/v1/invites/redeem";
const session = "/v1/session";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

test("Feature 07 acceptance on disposable PostgreSQL", async (t) => {
  const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
  assert.deepEqual(consentSchema, contract.components.schemas.Consent);
  assert.deepEqual(inviteSchema, contract.components.schemas.Invite);
  assert.deepEqual(redeemSchema, contract.components.schemas.Redeem);
  const { env, origin, admin, pool, resources } = await startAuthTestStack(t);
  let logs = "";
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  const app = createApi(() => Promise.resolve(true), { stream });
  resources.push(() => app.close());
  const sessions = createSessionStore(pool);
  registerSessionRoutes(app, sessions, origin);
  registerRoomRoutes(app, createRoomStore(pool), sessions, origin);
  registerAssessmentRoutes(app, createAssessmentStore(pool), sessions, origin);
  registerInvitationRoutes(app, createInvitationStore(pool), sessions, origin);

  const tokens: string[] = [];
  const secretCookies: string[] = [];
  type Login = { identity: Identity; cookie: string };
  function fromResponse(response: Awaited<ReturnType<typeof app.inject>>, status: number): Login {
    assert.equal(response.statusCode, status);
    const header = response.headers["set-cookie"];
    assert.ok(typeof header === "string");
    assert.ok(
      /^__Host-trestel=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=14400$/.test(
        header,
      ),
    );
    const cookie = header.split(";")[0] ?? "";
    secretCookies.push(cookie.slice("__Host-trestel=".length));
    return { cookie, identity: response.json<Identity>() };
  }
  async function signIn(alias: string) {
    const response = await app.inject({
      method: "POST",
      url: session,
      headers: { origin },
      payload: { credential: fixtureCredential("owner", alias, env) },
    });
    return fromResponse(response, 200);
  }
  const get = (user: Login, url: string) => app.inject({ url, headers: { cookie: user.cookie } });
  function mutate(user: Login, method: "POST" | "PUT" | "DELETE", url: string, payload?: object) {
    return app.inject({
      method,
      url,
      headers: { origin, cookie: user.cookie, "x-csrf-token": user.identity.csrfToken },
      ...(payload && { payload }),
    });
  }
  async function provision(alias: string) {
    const owner = await signIn(alias);
    execFileSync("pnpm", ["db:seed", "--owner-alias", alias], { env, stdio: "ignore" });
    const assessmentId = (await get(owner, "/v1/assessments")).json<Page<Assessment>>().items[0]
      ?.id;
    assert.ok(assessmentId);
    const versions = (await get(owner, `/v1/assessments/${assessmentId}/versions`)).json<
      Page<Version>
    >();
    const versionId = versions.items[0]?.versionId;
    assert.ok(versionId);
    return { owner, versionId };
  }
  async function create(owner: Login, versionId: string) {
    const response = await mutate(owner, "POST", base, { versionId });
    assert.equal(response.statusCode, 201);
    return response.json<Room>().id;
  }
  async function issue(owner: Login, roomId: string) {
    const response = await mutate(owner, "POST", `${base}/${roomId}/invites`);
    assert.equal(response.statusCode, 201);
    assert.equal(response.headers["cache-control"], "no-store");
    const invite = response.json<Invite>();
    assert.ok(/^[A-Za-z0-9_-]{43}$/.test(invite.token));
    tokens.push(invite.token);
    return invite;
  }
  const redeem = (invite: Invite, alias: string, source: string, aiAllowed = false) =>
    app.inject({
      method: "POST",
      url: exchange,
      remoteAddress: source,
      headers: { origin },
      payload: { token: invite.token, alias, aiAllowed },
    });
  const guestCount = () => admin("SELECT count(*) FROM trestel.users WHERE role = 'candidate';\n");
  const { owner, versionId } = await provision("Inviting-owner");
  const { owner: foreign } = await provision("Foreign-invite-owner");
  const room = await create(owner, versionId);
  const otherRoom = await create(owner, versionId);
  let guest: Login;

  await t.test("owned issuance, replacement, expiry, revocation and safe metadata", async () => {
    const a = await issue(owner, room);
    const verified = admin(`SELECT token_hash = decode('${digest(a.token)}', 'hex')
      AND expires_at > clock_timestamp() + interval '14 minutes'
      AND expires_at <= clock_timestamp() + interval '15 minutes'
      FROM trestel.invites WHERE id = '${a.id}';\n`);
    assert.equal(verified, "t");
    assert.equal((await mutate(foreign, "POST", `${base}/${room}/invites`)).statusCode, 404);
    assert.equal(
      (await mutate(foreign, "DELETE", `${base}/${room}/invites/${a.id}`)).statusCode,
      404,
    );
    assert.equal(
      (await mutate(owner, "DELETE", `${base}/${otherRoom}/invites/${a.id}`)).statusCode,
      404,
    );
    const b = await issue(owner, room);
    assert.ok(a.token !== b.token && a.id !== b.id);
    assert.equal((await redeem(a, "Old", "127.0.0.2")).statusCode, 409);
    const ownerRoom = await get(owner, `${base}/${room}`);
    assert.equal(ownerRoom.json<Room>().invitation?.id, b.id);
    assert.ok(!ownerRoom.body.includes(b.token));
    assert.equal(
      (await mutate(owner, "DELETE", `${base}/${room}/invites/${b.id}`)).statusCode,
      204,
    );
    assert.equal((await redeem(b, "Revoked", "127.0.0.2")).statusCode, 409);
    const expired = await issue(owner, room);
    admin(
      `UPDATE trestel.invites SET expires_at = now() - interval '1 second' WHERE id = '${expired.id}';\n`,
    );
    assert.equal((await redeem(expired, "Expired", "127.0.0.2")).statusCode, 409);
    const fresh = await issue(owner, room);
    assert.equal((await get(owner, `${base}/${room}`)).json<Room>().invitation?.id, fresh.id);
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: `${base}/${room}/invites`,
          headers: { origin, cookie: owner.cookie },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: exchange,
          headers: { origin: "https://outside.invalid" },
          payload: { token: fresh.token, alias: "Cross origin", aiAllowed: false },
        })
      ).statusCode,
      403,
    );
  });

  await t.test(
    "redemption race creates one identity and admits one room-scoped candidate",
    async () => {
      const invite = await issue(owner, room);
      const before = Number(guestCount());
      const responses = await Promise.all([
        redeem(invite, "Guest one", "127.0.0.3"),
        redeem(invite, "Guest two", "127.0.0.4"),
      ]);
      assert.deepEqual(responses.map(({ statusCode }) => statusCode).sort(), [201, 409]);
      const winner = responses.find(({ statusCode }) => statusCode === 201);
      assert.ok(winner);
      guest = fromResponse(winner, 201);
      assert.equal(guest.identity.roomId, room);
      assert.equal(guest.identity.role, "candidate");
      assert.equal(Number(guestCount()), before + 1);
      assert.equal(
        admin(
          `SELECT count(*) FROM trestel.participants WHERE room_id = '${room}' AND role = 'candidate';\n`,
        ),
        "1",
      );
      assert.deepEqual((await get(guest, session)).json(), guest.identity);
      const view = await get(guest, `${base}/${room}`);
      assert.equal(view.json<Room>().guestAlias, guest.identity.alias);
      assert.equal(view.json<Room>().aiAllowed, false);
      assert.doesNotMatch(view.body, /invitation|reviewStatus|prompt|starter|hidden/);
      assert.equal((await get(guest, `${base}/${otherRoom}`)).statusCode, 404);
      assert.equal((await get(guest, `${base}/${room}/problem`)).statusCode, 404);
      assert.equal((await mutate(guest, "POST", `${base}/${room}/invites`)).statusCode, 403);
      assert.equal((await mutate(owner, "POST", `${base}/${room}/invites`)).statusCode, 409);
      assert.equal(
        (await mutate(owner, "DELETE", `${base}/${room}/invites/${invite.id}`)).statusCode,
        409,
      );
      assert.equal((await redeem(invite, "Third profile", "127.0.0.4")).statusCode, 409);
    },
  );

  await t.test("failed admission rolls back consumption and the synthetic guest", async () => {
    const invite = await issue(owner, otherRoom);
    const before = guestCount();
    admin(
      "ALTER TABLE trestel.participants ADD CONSTRAINT reject_test_guest CHECK (role <> 'candidate') NOT VALID;\n",
    );
    try {
      assert.equal((await redeem(invite, "Rollback guest", "127.0.0.8")).statusCode, 503);
      assert.equal(guestCount(), before);
      assert.equal(
        admin(`SELECT redeemed_at IS NULL FROM trestel.invites WHERE id = '${invite.id}';\n`),
        "t",
      );
    } finally {
      admin("ALTER TABLE trestel.participants DROP CONSTRAINT reject_test_guest;\n");
    }
    const renewed = await redeem(invite, "Retry guest", "127.0.0.8", true);
    assert.equal(renewed.statusCode, 201);
    const secondGuest = fromResponse(renewed, 201);
    assert.equal((await get(secondGuest, `${base}/${otherRoom}`)).json<Room>().aiAllowed, true);
    assert.ok(logs.includes("Request failed"));
  });

  await t.test(
    "consent changes append scoped events and room deletion revokes access immediately",
    async () => {
      const url = `${base}/${room}/consent`;
      assert.equal((await mutate(owner, "PUT", url, { aiAllowed: true })).statusCode, 403);
      assert.equal(
        (await mutate(guest, "PUT", `${base}/${otherRoom}/consent`, { aiAllowed: true }))
          .statusCode,
        404,
      );
      for (const allowed of [true, false, false]) {
        const updated = await mutate(guest, "PUT", url, { aiAllowed: allowed });
        assert.equal(updated.statusCode, 200);
        assert.deepEqual(updated.json(), { aiAllowed: allowed });
        assert.equal((await get(owner, `${base}/${room}`)).json<Room>().aiAllowed, allowed);
      }
      const events = admin(`SELECT seq, visibility, kind, payload FROM trestel.room_events
      WHERE room_id = '${room}' ORDER BY seq;\n`);
      assert.deepEqual(events.split("\n"), [
        '1|shared|consent|{"aiAllowed": false}',
        '2|shared|consent|{"aiAllowed": true}',
        '3|shared|consent|{"aiAllowed": false}',
      ]);
      assert.equal((await mutate(foreign, "DELETE", `${base}/${room}`)).statusCode, 404);
      assert.equal((await mutate(owner, "DELETE", `${base}/${room}`)).statusCode, 204);
      assert.equal((await get(guest, session)).statusCode, 401);
      assert.equal((await get(owner, `${base}/${room}`)).statusCode, 404);
      assert.equal(
        admin(
          `SELECT count(*) FROM trestel.sessions WHERE room_id = '${room}' AND revoked_at IS NULL;\n`,
        ),
        "0",
      );
      assert.equal(
        admin(`SELECT count(*) FROM trestel.copilot_room_consent WHERE room_id = '${room}';\n`),
        "0",
      );

      const vacant = await create(owner, versionId);
      const pending = await issue(owner, vacant);
      assert.equal((await mutate(owner, "DELETE", `${base}/${vacant}`)).statusCode, 204);
      assert.equal((await redeem(pending, "Removed", "127.0.0.5")).statusCode, 409);
    },
  );

  await t.test(
    "failed redemption has a per-source budget and secrets stay out of logs",
    async () => {
      const invalid = { id: "", token: randomBytes(32).toString("base64url"), expiresAt: "" };
      for (let i = 0; i < 5; i++)
        assert.equal((await redeem(invalid, "Rate probe", "127.0.0.6")).statusCode, 409);
      const denied = await redeem(invalid, "Rate probe", "127.0.0.6");
      assert.equal(denied.statusCode, 429);
      assert.ok(Number(denied.headers["retry-after"]) > 0);
      assert.equal((await redeem(invalid, "Other source", "127.0.0.7")).statusCode, 409);
      for (const secret of [...tokens, ...secretCookies]) {
        assert.ok(!logs.includes(secret), "An invite or session secret appeared in the API log.");
      }
      await assert.rejects(pool.query("SELECT payload FROM trestel.room_events"), {
        code: "42501",
      });
    },
  );

  await t.test("HTTPS browser acceptance and winner counts", () => {
    t.diagnostic(`Browser origin ${origin}`);
    const before = Number(guestCount());
    execFileSync(
      "pnpm",
      [
        "--filter",
        "@trestel/web",
        "exec",
        "playwright",
        "test",
        "-c",
        "invitation.playwright.config.ts",
      ],
      { env: { ...env, TRESTEL_WEB_ORIGIN: origin }, stdio: "inherit" },
    );
    assert.equal(Number(guestCount()), before + 2);
    assert.equal(
      admin(`SELECT count(*) FROM trestel.users u WHERE u.role = 'candidate'
      AND NOT EXISTS (SELECT FROM trestel.participants p WHERE p.user_id = u.id);\n`),
      "0",
    );
  });
});
