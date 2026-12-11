import { defineConfig, devices } from "@playwright/test";

const localTestBaseURL = "https://vicartech-local.localhost:8444";

export default defineConfig({
  testDir: "./tests/e2e/local-test",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/local-test/global-setup.mjs",
  globalTeardown: "./tests/e2e/local-test/global-teardown.mjs",
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    browserName: "firefox",
    baseURL: localTestBaseURL,
    ignoreHTTPSErrors: false,
    trace: "off",
    video: "off",
    screenshot: "off",
    ...devices["Desktop Firefox"],
  },
});
