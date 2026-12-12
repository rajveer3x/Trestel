import { createPool } from "@trestel/db";
import { createAssessmentStore } from "@trestel/db/assessments";
import { createInvitationStore } from "@trestel/db/invitations";
import { createRoomStore } from "@trestel/db/rooms";
import { createSessionStore } from "@trestel/db/sessions";
import { createApi } from "./app.ts";
import { registerAssessmentRoutes } from "./assessments.ts";
import { registerSessionRoutes } from "./auth.ts";
import { readConfig } from "./config.ts";
import { registerInvitationRoutes } from "./invitations.ts";
import { createReadiness, dependencyProbes } from "./readiness.ts";
import { startRoomExpirySweep } from "./room-expiry.ts";
import { registerRoomRoutes } from "./rooms.ts";

async function start() {
  const config = readConfig(process.env);
  const app = createApi(createReadiness(dependencyProbes(config)), true, true);
  const pool = createPool({
    host: "127.0.0.1",
    port: config.postgres.port,
    database: "trestel",
    user: "trestel_app",
    password: config.appPassword,
    statement_timeout: 3000,
  });
  let stopExpiry: (() => Promise<void>) | undefined;
  app.addHook("onClose", async () => {
    await stopExpiry?.();
    await pool.end();
  });
  const sessions = createSessionStore(pool);
  const rooms = createRoomStore(pool);
  registerSessionRoutes(app, sessions, config.origin);
  registerAssessmentRoutes(app, createAssessmentStore(pool), sessions, config.origin);
  registerRoomRoutes(app, rooms, sessions, config.origin);
  registerInvitationRoutes(app, createInvitationStore(pool), sessions, config.origin);
  await app.listen({ host: "127.0.0.1", port: config.apiPort });
  if (config.appPassword) {
    stopExpiry = startRoomExpirySweep(rooms, () => app.log.warn("Room expiry sweep failed"));
  }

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
  console.error("API startup failed. Check the local environment and API port.");
  process.exitCode = 1;
});
