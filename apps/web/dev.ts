import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const server = await createServer();
await server.listen();
server.printUrls();

const api = spawn(
  process.execPath,
  [
    "--conditions=development",
    "--env-file=.env.example",
    "--env-file-if-exists=.env",
    "apps/api/src/main.ts",
  ],
  { cwd: fileURLToPath(new URL("../../", import.meta.url)), stdio: "inherit" },
);

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  api.kill("SIGTERM");
  await server.close();
}
process.on("SIGINT", close);
process.on("SIGTERM", close);
api.on("exit", () => {
  if (!closing) console.warn("API stopped. Start it again with pnpm dev:api.");
});
