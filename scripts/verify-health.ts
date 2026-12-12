import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";

const contract = JSON.parse(readFileSync("docs/engineering/openapi.json", "utf8"));
const ajv = new Ajv2020();
const health = ajv.compile(contract.components.schemas.Health);
const unavailable = ajv.compile(
  contract.components.responses.E503.content["application/json"].schema,
);

// Docker can assign a different random port on restart. Keep both mappings
// stable through the outage without requiring the development ports to be free.
async function selectPorts() {
  async function port(server: Server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return String(address.port);
  }

  await using postgres = createServer();
  await using redis = createServer();
  return { TRESTEL_PG_PORT: await port(postgres), TRESTEL_REDIS_PORT: await port(redis) };
}

test("the same API survives each dependency outage", async (t) => {
  const project = `trestel-check-${randomUUID()}`;
  const secrets = { POSTGRES_PASSWORD: randomUUID(), REDIS_PASSWORD: randomUUID() };
  const env = { ...process.env, ...secrets, ...(await selectPorts()) };
  function compose(...args: string[]) {
    return execFileSync(
      "docker",
      [
        "compose",
        "--progress",
        "quiet",
        "-f",
        "compose.yaml",
        "--env-file",
        "/dev/null",
        "-p",
        project,
        ...args,
      ],
      {
        encoding: "utf8",
        env,
      },
    ).trim();
  }

  // Only this run's randomly named volumes and containers are disposable.
  t.after(() => {
    compose("down", "--volumes");
  });
  compose("up", "-d", "--wait", "--wait-timeout", "60", "postgres", "redis");

  const api = spawn(process.execPath, ["--conditions=development", "apps/api/src/main.ts"], {
    env,
  });
  const exited = once(api, "close");
  let logs = "";
  for (const stream of [api.stdout, api.stderr]) {
    stream.on("data", (chunk) => {
      logs += chunk;
    });
  }
  function checkRedaction(text: string) {
    for (const secret of Object.values(secrets)) {
      assert.ok(!text.includes(secret), "A credential was exposed");
    }
  }

  async function check(route: "live" | "ready", expected: 200 | 503) {
    assert.equal(api.exitCode, null);
    const started = performance.now();
    const response = await fetch(`http://127.0.0.1:${process.env.TRESTEL_API_PORT ?? 3000}/health/${route}`, {
      signal: AbortSignal.timeout(1000),
      headers: {
        cookie: `session=${secrets.POSTGRES_PASSWORD}`,
        "request-id": secrets.REDIS_PASSWORD,
      },
    });
    const text = await response.text();
    const elapsed = performance.now() - started;
    checkRedaction(text + JSON.stringify(Object.fromEntries(response.headers)));
    assert.equal(response.status, expected);
    assert.ok(elapsed < 1000, "Health deadline exceeded");
    const body = JSON.parse(text);
    if (expected === 200) {
      assert.ok(health(body));
      assert.deepEqual(body, { status: route });
    } else {
      assert.ok(unavailable(body));
    }
    t.diagnostic(`${route} ${expected} in ${Math.ceil(elapsed)} ms`);
  }

  try {
    await t.waitFor(() => assert.ok(logs.includes("Server listening") || api.exitCode !== null));
    assert.equal(api.exitCode, null, "API could not start. Check the API port.");
    await check("live", 200);
    await check("ready", 200);
    for (const service of ["redis", "postgres"]) {
      compose("stop", service);
      t.diagnostic(`${service} stopped`);
      await check("live", 200);
      await check("ready", 503);
      compose("start", "--wait", "--wait-timeout", "60", service);
      t.diagnostic(`${service} restored`);
      await check("ready", 200);
    }
    api.kill("SIGTERM");
    await t.waitFor(() => assert.ok(api.exitCode !== null || api.signalCode !== null), {
      timeout: 3000,
    });
    assert.deepEqual(await exited, [0, null]);
    assert.ok(logs.includes("API stopped"));
  } finally {
    if (api.exitCode === null && api.signalCode === null) api.kill("SIGKILL");
    await exited;
    checkRedaction(logs);
  }
});
