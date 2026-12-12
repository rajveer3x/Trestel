import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import type { TestContext } from "node:test";
import { createPool } from "../packages/db/src/index.ts";

async function testPorts() {
  await using api = createServer();
  await using web = createServer();
  async function port(server: typeof api) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    return String(address.port);
  }
  return {
    TRESTEL_API_PORT: await port(api),
    TRESTEL_WEB_PORT: await port(web),
  };
}

export async function startAuthTestStack(t: TestContext) {
  const env = {
    ...process.env,
    ...(await testPorts()),
    COMPOSE_PROJECT_NAME: `trestel-auth-${randomUUID()}`,
    COMPOSE_FILE: "compose.yaml",
    COMPOSE_ENV_FILES: "/dev/null",
    TRESTEL_PG_PORT: "0",
    POSTGRES_PASSWORD: randomBytes(32).toString("hex"),
    TRESTEL_APP_DB_PASSWORD: randomBytes(32).toString("hex"),
  };
  const origin = `https://localhost:${env.TRESTEL_WEB_PORT}`;
  function compose(args: string[], input?: string) {
    return execFileSync("docker", ["compose", "--progress", "quiet", ...args], {
      env,
      encoding: "utf8",
      ...(input && { input }),
    }).trim();
  }
  function admin(sql: string) {
    // Only SQLSTATE diagnostics leave the disposable admin connection.
    return compose(
      [
        "exec",
        "-T",
        "postgres",
        "psql",
        "-XqAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "VERBOSITY=sqlstate",
        "-U",
        "postgres",
        "-d",
        "trestel",
      ],
      sql,
    );
  }

  const resources: Array<() => Promise<unknown>> = [];
  t.after(async () => {
    try {
      for (const close of resources.reverse()) await close();
    } finally {
      compose(["down", "--volumes"]);
    }
  });
  compose(["up", "-d", "--wait", "--wait-timeout", "60", "postgres"]);
  const address = compose(["port", "postgres", "5432"]);
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  env.TRESTEL_PG_PORT = address.split(":")[1] ?? "";
  execFileSync("pnpm", ["db:migrate"], { env, stdio: "ignore" });
  admin(`ALTER ROLE trestel_app PASSWORD '${env.TRESTEL_APP_DB_PASSWORD}';\n`);

  const pool = createPool({
    host: "127.0.0.1",
    port: Number(env.TRESTEL_PG_PORT),
    database: "trestel",
    user: "trestel_app",
    password: env.TRESTEL_APP_DB_PASSWORD,
  });
  resources.push(() => pool.end());
  return { env, origin, admin, pool, resources };
}
