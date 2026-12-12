import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test",
  workers: 1,
  use: {
    baseURL: "https://localhost:5173",
    ignoreHTTPSErrors: true,
    browserName: "chromium",
  },
  snapshotPathTemplate: "{testDir}/baselines/{arg}-{platform}{ext}",
  webServer: [
    {
      command: "pnpm dev",
      url: "https://localhost:5173",
      ignoreHTTPSErrors: true,
      timeout: 30_000,
    },
    {
      command: "pnpm preview",
      url: "https://localhost:4173",
      ignoreHTTPSErrors: true,
      timeout: 30_000,
    },
  ],
});
