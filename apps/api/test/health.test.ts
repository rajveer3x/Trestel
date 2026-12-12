import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { test } from "node:test";
import { healthSchema, unavailableSchema } from "@trestel/contracts";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createApi } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { createReadiness, dependencyProbes } from "../src/readiness.ts";

const api = JSON.parse(
  readFileSync(new URL("../../../docs/engineering/openapi.json", import.meta.url), "utf8"),
);
const ajv = new Ajv2020();
const health = ajv.compile(api.components.schemas.Health);
const unavailable = ajv.compile(api.components.responses.E503.content["application/json"].schema);
const secret = "synthetic-password-for-test";
const env = { POSTGRES_PASSWORD: secret, REDIS_PASSWORD: secret };

test("shared response schemas match the OpenAPI definitions for both routes", () => {
  assert.deepEqual(healthSchema, api.components.schemas.Health);
  assert.deepEqual(
    unavailableSchema,
    api.components.responses.E503.content["application/json"].schema,
  );
  for (const path of ["/health/live", "/health/ready"]) {
    const responses = api.paths[path].get.responses;
    assert.equal(
      responses[200].content["application/json"].schema.$ref,
      "#/components/schemas/Health",
    );
    assert.equal(responses[503].$ref, "#/components/responses/E503");
  }
});

test("configuration rejects invalid ports and credentials without echoing input", () => {
  for (const override of [
    { POSTGRES_PASSWORD: "" },
    { REDIS_PASSWORD: " " },
    { TRESTEL_PG_PORT: "0" },
    { TRESTEL_REDIS_PORT: "65536" },
    { TRESTEL_PG_PORT: secret },
  ]) {
    assert.throws(
      () => readConfig({ ...env, ...override }),
      (error: Error) => !error.message.includes(secret) && /Invalid/.test(error.message),
    );
  }
});

test("public health responses match OpenAPI and recover without rebuilding the API", async (t) => {
  let down = true;
  let calls = 0;
  const ready = createReadiness({
    postgres: async () => {
      calls++;
      if (down) throw new Error(`postgres://user:${secret}@localhost`);
    },
    redis: async () => {},
  });
  const app = createApi(ready);
  t.after(() => app.close());
  const live = await app.inject("/health/live");
  assert.equal(calls, 0);
  assert.equal(live.statusCode, 200);
  assert.ok(health(live.json()));
  assert.deepEqual(live.json(), { status: "live" });

  const failed = await app.inject({
    url: "/health/ready",
    headers: { "request-id": secret, cookie: `session=${secret}` },
  });
  assert.equal(failed.statusCode, 503);
  assert.ok(unavailable(failed.json()));
  assert.equal(failed.body.includes(secret), false);
  down = false;
  const restored = await app.inject("/health/ready");
  assert.equal(restored.statusCode, 200);
  assert.ok(health(restored.json()));
  assert.deepEqual(restored.json(), { status: "ready" });
});

test("unexpected errors, unknown paths and query fields never echo untrusted text", async (t) => {
  const app = createApi(async () => {
    throw new Error(secret);
  });
  t.after(() => app.close());
  for (const [url, status] of [
    ["/health/ready", 503],
    [`/${secret}`, 404],
    [`/%ZZ${secret}`, 400],
    [`/health/live?token=${secret}`, 400],
  ] as const) {
    const response = await app.inject(url);
    assert.equal(response.statusCode, status);
    assert.ok(ajv.validate(api.components.schemas.Error, response.json()));
    assert.equal(response.body.includes(secret), false);
  }
});

test("overlapping requests share one concurrent pair and cancel stalled sockets in under a second", async (t) => {
  const sockets = new Set<Socket>();
  let connections = 0;
  const server = createServer((socket) => {
    connections++;
    sockets.add(socket);
    socket.resume();
    socket.on("error", () => {});
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    for (const socket of sockets) socket.destroy();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const port = String(address.port);
  const ready = createReadiness(
    dependencyProbes(
      readConfig({
        ...env,
        TRESTEL_PG_PORT: port,
        TRESTEL_REDIS_PORT: port,
      }),
    ),
  );
  const app = createApi(ready);
  t.after(() => app.close());
  await app.ready();
  const start = performance.now();
  const pending = Promise.all(Array.from({ length: 20 }, () => app.inject("/health/ready")));
  await t.waitFor(() => assert.equal(connections, 2), { timeout: 500 });
  assert.equal((await app.inject("/health/live")).statusCode, 200);
  const results = await pending;
  assert.ok(performance.now() - start < 1000);
  for (const result of results) {
    assert.equal(result.statusCode, 503);
    assert.ok(unavailable(result.json()));
  }
  assert.equal(connections, 2);
  await t.waitFor(() => assert.equal(sockets.size, 0), { timeout: 500 });
});
