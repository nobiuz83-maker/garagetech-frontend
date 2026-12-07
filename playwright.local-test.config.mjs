import { defineConfig, devices } from "@playwright/test";

const localTestBaseURL = "https://vicartech-local.localhost:8444";

export default defineConfig({
  testDir: "./tests/e2e/local-test",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: localTestBaseURL,
    ignoreHTTPSErrors: false,
    trace: "off",
    video: "off",
    screenshot: "off",
    ...devices["Desktop Chrome"],
  },
});
