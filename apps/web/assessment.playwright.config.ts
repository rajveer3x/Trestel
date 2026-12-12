import { defineConfig } from "@playwright/test";
import auth from "./auth.playwright.config.ts";

export default defineConfig({
  ...auth,
  testDir: "./assessment-test",
  outputDir: "./assessment-test/test-results",
  use: { ...auth.use, permissions: ["clipboard-read", "clipboard-write"] },
});
