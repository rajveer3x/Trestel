import { defineConfig } from "@playwright/test";

const origin = process.env.TRESTEL_WEB_ORIGIN;
if (!origin || !process.env.COMPOSE_PROJECT_NAME?.startsWith("trestel-auth-")) {
  throw new Error("Run pnpm test:auth from the repository root.");
}

export default defineConfig({
  testDir: "./auth-test",
  workers: 1,
  use: { baseURL: origin, ignoreHTTPSErrors: true, browserName: "chromium" },
  webServer: {
    command: "pnpm dev:stack",
    url: `${origin}/health/live`,
    ignoreHTTPSErrors: true,
    timeout: 30_000,
  },
});
