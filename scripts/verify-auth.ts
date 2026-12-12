import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createApi } from "../apps/api/src/app.ts";
import {
  registerSessionRoutes,
  requireOrigin,
  requireOwnership,
  requirePrincipal,
} from "../apps/api/src/auth.ts";
import { identitySchema, loginSchema, type Identity } from "../packages/contracts/src/index.ts";
import { createSessionStore } from "../packages/db/src/sessions.ts";
import { fixtureCredential } from "./auth-fixtures.ts";
import { startAuthTestStack } from "./auth-stack.ts";

function digest(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

test("Feature 04 acceptance on disposable PostgreSQL", async (t) => {
  const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
  assert.deepEqual(loginSchema, contract.components.schemas.Login);
  assert.deepEqual(identitySchema, contract.components.schemas.Identity);
  const errorSchema = new Ajv2020().compile(contract.components.schemas.Error);

  const { env, origin, admin, pool, resources } = await startAuthTestStack(t);
  const store = createSessionStore(pool);
  let logs = "";
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  const app = createApi(() => Promise.resolve(true), { stream });
  resources.push(() => app.close());
  registerSessionRoutes(app, store, origin);
  const room = { ownerId: "" };
  app.get("/test/owner", async (request) => {
    requireOrigin(request, origin);
    requireOwnership(await requirePrincipal(store, request), room);
    return { access: true };
  });

  const session = "/v1/session";
  const headers = { origin, "content-type": "application/json" };
  const routeWithCookie = (cookie: string, url = session) =>
    app.inject({ method: "GET", url, headers: { cookie } });
  const login = (credential: string, options: { cookie?: string; source?: string } = {}) =>
    app.inject({
      method: "POST",
      url: session,
      payload: { credential },
      remoteAddress: options.source ?? "127.0.0.2",
      headers: {
        ...headers,
        ...(options.cookie && { cookie: options.cookie }),
      },
    });
  function parseLogin(response: Awaited<ReturnType<typeof login>>) {
    assert.equal(response.statusCode, 200, "Expected a successful exchange");
    const identity = response.json<Identity>();
    const cookie = String(response.headers["set-cookie"]).split(";")[0];
    assert.ok(cookie);
    assert.ok(cookie.startsWith("__Host-trestel="));
    return { cookie, identity };
  }
  function fails(response: Awaited<ReturnType<typeof login>>, status: number, code: string) {
    assert.equal(response.statusCode, status);
    const body = response.json<{ code: string }>();
    assert.ok(errorSchema(body), "The response should use the OpenAPI Error shape");
    assert.equal(body.code, code);
  }

  await t.test("CLI, atomic exchange, rotation, expiry and role/ownership", async () => {
    const invalidCli = spawnSync("pnpm", ["auth:issue", "--role", "candidate", "--alias", "No"], {
      env,
    });
    assert.equal(invalidCli.status, 1);
    const redirected = spawnSync("pnpm", ["auth:issue", "--role", "owner", "--alias", "No"], {
      env,
    });
    assert.equal(redirected.status, 1);
    assert.match(String(redirected.stderr), /interactive terminal/);

    const credential = fixtureCredential("owner", "Auth-owner", env);
    const hashed = digest(credential);
    const stored = admin(`SELECT expires_at > now() + interval '9 minutes'
      AND expires_at <= now() + interval '10 minutes'
      FROM trestel.login_credentials WHERE secret_hash = decode('${hashed}', 'hex');\n`);
    assert.equal(stored, "t");

    fails(
      await app.inject({
        method: "POST",
        url: session,
        headers,
        payload: { credential, role: "operator" },
      }),
      400,
      "invalid_request",
    );
    fails(
      await app.inject({
        method: "POST",
        url: session,
        headers: { ...headers, origin: "https://unrelated.invalid" },
        payload: { credential },
      }),
      403,
      "forbidden",
    );
    fails(
      await app.inject({
        method: "POST",
        url: session,
        headers: { origin, "content-type": "text/plain" },
        payload: credential,
      }),
      415,
      "unsupported_media",
    );
    fails(
      await app.inject({
        method: "POST",
        url: session,
        headers,
        payload: { credential: "界".repeat(1500) },
      }),
      413,
      "too_large",
    );

    const raced = await Promise.all([login(credential), login(credential)]);
    assert.deepEqual(raced.map((response) => response.statusCode).sort(), [200, 409]);
    const winner = raced.find((response) => response.statusCode === 200);
    assert.ok(winner);
    const first = parseLogin(winner);
    const cookieSecret = first.cookie.slice("__Host-trestel=".length);
    const sessionHash = digest(cookieSecret);
    const sessionCount = admin(
      `SELECT count(*), count(*) FILTER (WHERE secret_hash = decode('${sessionHash}', 'hex'))
      FROM trestel.sessions WHERE user_id = '${first.identity.userId}';\n`,
    );
    assert.equal(sessionCount, "1|1");
    assert.equal(first.identity.role, "owner");
    assert.deepEqual((await routeWithCookie(first.cookie)).json(), first.identity);
    fails(await login(credential), 409, "state_conflict");
    fails(
      await app.inject({
        method: "GET",
        url: session,
        headers: {
          cookie: first.cookie,
          origin: "https://unrelated.invalid",
        },
      }),
      403,
      "forbidden",
    );

    room.ownerId = first.identity.userId;
    assert.equal((await routeWithCookie(first.cookie, "/test/owner")).statusCode, 200);
    const otherOwner = parseLogin(await login(fixtureCredential("owner", "Other-owner", env)));
    fails(await routeWithCookie(otherOwner.cookie, "/test/owner"), 404, "not_found");
    const operator = parseLogin(await login(fixtureCredential("operator", "Auth-operator", env)));
    fails(await routeWithCookie(operator.cookie, "/test/owner"), 403, "forbidden");

    const expired = fixtureCredential("owner", "Auth-owner", env);
    admin(`UPDATE trestel.login_credentials SET expires_at = now() - interval '1 second'
      WHERE secret_hash = decode('${digest(expired)}', 'hex');\n`);
    fails(await login(expired), 409, "state_conflict");

    const next = parseLogin(
      await login(fixtureCredential("owner", "Auth-owner", env), {
        cookie: first.cookie,
      }),
    );
    assert.equal(next.identity.userId, first.identity.userId);
    assert.ok(next.cookie !== first.cookie && next.identity.csrfToken !== first.identity.csrfToken);
    fails(await routeWithCookie(first.cookie), 401, "session_required");
    const logout = (csrf?: string, requestOrigin = origin) =>
      app.inject({
        method: "DELETE",
        url: session,
        headers: {
          cookie: next.cookie,
          origin: requestOrigin,
          ...(csrf && { "x-csrf-token": csrf }),
        },
      });
    fails(await logout(), 403, "csrf_failed");
    fails(await logout(first.identity.csrfToken), 403, "csrf_failed");
    fails(await logout(next.identity.csrfToken, "https://unrelated.invalid"), 403, "forbidden");
    assert.equal((await logout(next.identity.csrfToken)).statusCode, 204);
    fails(await routeWithCookie(next.cookie), 401, "session_required");

    admin(`UPDATE trestel.sessions SET expires_at = now() - interval '1 second'
      WHERE user_id = '${otherOwner.identity.userId}';\n`);
    fails(await routeWithCookie(otherOwner.cookie), 401, "session_required");

    const unused = fixtureCredential("operator", "Auth-operator", env);
    execFileSync("pnpm", ["auth:revoke", "--role", "operator", "--alias", "Auth-operator"], {
      env,
      stdio: "ignore",
    });
    fails(await routeWithCookie(operator.cookie), 401, "session_required");
    fails(await login(unused), 409, "state_conflict");

    for (const sql of [
      "UPDATE trestel.users SET role = 'operator'",
      "INSERT INTO trestel.login_credentials (secret_hash, user_id, expires_at) VALUES (NULL, NULL, now())",
      "DELETE FROM trestel.sessions",
    ])
      await assert.rejects(pool.query(sql), { code: "42501" });

    const retryable = fixtureCredential("owner", "Exchange-retry", env);
    const retryId = admin(
      "SELECT id FROM trestel.users WHERE subject = 'local:owner:Exchange-retry';\n",
    );
    assert.match(retryId, /^[a-f\d-]{36}$/);
    admin(
      `ALTER TABLE trestel.sessions ADD CONSTRAINT test_reject_session CHECK (user_id <> '${retryId}');\n`,
    );
    try {
      fails(await login(retryable, { source: "127.0.0.4" }), 503, "unavailable");
    } finally {
      admin("ALTER TABLE trestel.sessions DROP CONSTRAINT test_reject_session;\n");
    }
    assert.equal((await login(retryable, { source: "127.0.0.4" })).statusCode, 200);
    assert.ok(logs.includes("Request failed"));
    for (const secret of [
      credential,
      expired,
      unused,
      retryable,
      first.cookie.split("=")[1],
      next.cookie.split("=")[1],
      first.identity.csrfToken,
      next.identity.csrfToken,
      env.TRESTEL_APP_DB_PASSWORD,
    ]) {
      assert.ok(secret && !logs.includes(secret), "An authentication secret appeared in logs");
    }
  });

  await t.test(
    "rate limiting counts failures separately per source and reports a retry interval",
    async () => {
      const guess = randomBytes(32).toString("base64url");
      for (let i = 0; i < 5; i++) {
        fails(await login(guess, { source: "127.0.0.3" }), 409, "state_conflict");
      }
      const limited = await login(guess, { source: "127.0.0.3" });
      fails(limited, 429, "rate_limited");
      const retry = Number(limited.headers["retry-after"]);
      assert.ok(retry > 0 && retry <= 60);
      fails(await login("invalid", { source: "127.0.0.5" }), 409, "state_conflict");
    },
  );

  await t.test("HTTPS browser acceptance", () => {
    t.diagnostic(`Browser origin ${origin}`);
    execFileSync(
      "pnpm",
      ["--filter", "@trestel/web", "exec", "playwright", "test", "-c", "auth.playwright.config.ts"],
      { env: { ...env, TRESTEL_WEB_ORIGIN: origin }, stdio: "inherit" },
    );
  });
});
