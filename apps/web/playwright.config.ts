import { defineConfig } from "@playwright/test";

const origin = `https://localhost:${process.env.TRESTEL_WEB_PORT ?? 5173}`;
const preview = `https://localhost:${process.env.TRESTEL_PREVIEW_PORT ?? 4173}`;

export default defineConfig({
  testDir: "./test",
  workers: 1,
  use: {
    baseURL: origin,
    ignoreHTTPSErrors: true,
    browserName: "chromium",
  },
  snapshotPathTemplate: "{testDir}/baselines/{arg}-{platform}{ext}",
  webServer: [
    {
      command: "pnpm dev",
      url: origin,
      ignoreHTTPSErrors: true,
      timeout: 30_000,
    },
    {
      command: "pnpm preview",
      url: preview,
      ignoreHTTPSErrors: true,
      timeout: 30_000,
    },
  ],
});
