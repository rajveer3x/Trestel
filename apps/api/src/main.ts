import { createApi } from "./app.ts";
import { readConfig } from "./config.ts";
import { createReadiness, dependencyProbes } from "./readiness.ts";

async function start() {
  const config = readConfig(process.env);
  const app = createApi(createReadiness(dependencyProbes(config)), true);
  await app.listen({ host: "127.0.0.1", port: 3000 });

  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    try {
      await app.close();
      app.log.info("API stopped");
    } catch {
      app.log.error("API shutdown failed");
      process.exitCode = 1;
    }
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch(() => {
  console.error("API startup failed. Check the local environment and port 3000.");
  process.exitCode = 1;
});
