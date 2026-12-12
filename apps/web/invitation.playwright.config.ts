import { defineConfig } from "@playwright/test";
import auth from "./auth.playwright.config.ts";

export default defineConfig({
  ...auth,
  testDir: "./invitation-test",
  outputDir: "./invitation-test/test-results",
});
