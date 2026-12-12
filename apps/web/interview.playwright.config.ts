import { defineConfig } from "@playwright/test";
import auth from "./auth.playwright.config.ts";

export default defineConfig({
  ...auth,
  testDir: "./interview-test",
  outputDir: "./interview-test/test-results",
});
