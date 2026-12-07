import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "vite";
import { resolve } from "node:path";
import { createViteConfiguration } from "./vite.config";

const frontendRoot = process.cwd();
const localTestEnvironmentDirectory = resolve(frontendRoot, "config/local-test");
const workflowCompanyEnvironmentKey = "VITE_WORKFLOW_COMPANY_ID";

function loadEnvironmentWithoutInheritedCompanyId(mode: string): Record<string, string> {
  const inheritedCompanyId = process.env[workflowCompanyEnvironmentKey];
  delete process.env[workflowCompanyEnvironmentKey];

  try {
    const environmentDirectory = mode === "local-test" ? localTestEnvironmentDirectory : frontendRoot;
    return loadEnv(mode, environmentDirectory, "VITE_");
  } finally {
    if (inheritedCompanyId === undefined) {
      delete process.env[workflowCompanyEnvironmentKey];
    } else {
      process.env[workflowCompanyEnvironmentKey] = inheritedCompanyId;
    }
  }
}

describe("Vite company configuration by environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not inject a static company ID into the LOCAL-TEST build", () => {
    const localTestEnvironment = loadEnvironmentWithoutInheritedCompanyId("local-test");

    expect(localTestEnvironment[workflowCompanyEnvironmentKey]).toBeUndefined();
  });

  it("does not inject a static company ID into the automated test build", () => {
    const testEnvironment = loadEnvironmentWithoutInheritedCompanyId("test");

    expect(testEnvironment[workflowCompanyEnvironmentKey]).toBeUndefined();
  });

  it("excludes the LOCAL-TEST Playwright specs from Vitest collection", () => {
    const configuration = createViteConfiguration({ mode: "test", command: "serve" });

    expect(configuration.test?.exclude).toContain("tests/e2e/local-test/**");
  });

});
