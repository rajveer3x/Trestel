import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));

export function fixtureCredential(role: "owner" | "operator", alias: string, env = process.env) {
  assert.match(alias, /^[a-z0-9-]+$/i);
  assert.ok(env.COMPOSE_PROJECT_NAME?.startsWith("trestel-auth-"), "Use a disposable auth stack");
  const command = ["pnpm", "auth:issue", "--role", role, "--alias", alias];
  const tty =
    process.platform === "darwin"
      ? ["-q", "/dev/null", ...command]
      : ["-q", "-e", "-c", command.join(" "), "/dev/null"];
  const result = spawnSync("script", tty, {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15_000,
  });
  const failure = result.stdout?.match(
    /Could not run psql[^\r\n]*|PostgreSQL rejected the operation \([A-Z0-9]+\)|Could not issue a credential[^\r\n]*|Issue credentials from an interactive terminal/,
  )?.[0];
  assert.equal(result.status, 0, failure ?? "The credential issuer failed in the test terminal");
  const credential = result.stdout.match(/(?:^|\n)([A-Za-z0-9_-]{43})\r?(?:\n|$)/)?.[1];
  assert.ok(credential, "Expected a credential in the test terminal");
  return credential;
}
