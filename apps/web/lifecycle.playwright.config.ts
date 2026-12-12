import { defineConfig } from "@playwright/test";
import auth from "./auth.playwright.config.ts";

export default defineConfig({
  ...auth,
  testDir: "./lifecycle-test",
  outputDir: "./lifecycle-test/test-results",
});
