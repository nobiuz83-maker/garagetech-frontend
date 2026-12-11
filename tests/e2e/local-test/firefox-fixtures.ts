import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { firefox, test as base } from "@playwright/test";

/* Playwright's fixture `use` callbacks are not React hooks. */
/* eslint-disable react-hooks/rules-of-hooks */
export const test = base.extend({
  context: async ({ browserName }, use, testInfo) => {
    if (browserName !== "firefox") {
      throw new Error("LOCAL-TEST functional tests must use Firefox.");
    }
    const trustedProfileDirectory = process.env.LOCAL_TEST_FIREFOX_PROFILE;
    if (!trustedProfileDirectory) {
      throw new Error("The LOCAL-TEST Firefox profile was not initialized with the LOCAL-TEST certificate authority.");
    }

    const profileDirectory = mkdtempSync(join(tmpdir(), `vct-local-test-firefox-${testInfo.workerIndex}-`));
    cpSync(trustedProfileDirectory, profileDirectory, { recursive: true, dereference: false });

    const context = await firefox.launchPersistentContext(profileDirectory, {
      headless: true,
      acceptDownloads: true,
      viewport: { width: 1440, height: 1000 },
    });

    try {
      await use(context);
    } finally {
      await context.close();
      rmSync(profileDirectory, { recursive: true, force: true });
    }
  },
  page: async ({ context }, use) => {
    const page = context.pages()[0] ?? await context.newPage();
    await use(page);
  },
});
