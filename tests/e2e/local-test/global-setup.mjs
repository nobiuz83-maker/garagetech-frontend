import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { firefox } from "@playwright/test";

const certificateAuthorityPath = "/etc/vicartech-local-test/pki/ca.crt";

export default async function globalSetup() {
  const certificateAuthority = statSync(certificateAuthorityPath);
  if (!certificateAuthority.isFile() || (certificateAuthority.mode & 0o022) !== 0) {
    throw new Error("The LOCAL-TEST certificate authority must be a protected regular file.");
  }

  const runtimeDirectory = process.env.XDG_RUNTIME_DIR || tmpdir();
  const profileDirectory = mkdtempSync(join(runtimeDirectory, `vct-local-test-firefox-${userInfo().uid}-`));

  try {
    const context = await firefox.launchPersistentContext(profileDirectory, { headless: true });
    await context.close();
    execFileSync("certutil", [
      "-A", "-d", `sql:${profileDirectory}`, "-n", "ViCarTech LOCAL-TEST CA", "-t", "CT,,", "-i", certificateAuthorityPath,
    ], { stdio: "ignore" });
    process.env.LOCAL_TEST_FIREFOX_PROFILE = profileDirectory;
  } catch (error) {
    rmSync(profileDirectory, { recursive: true, force: true });
    throw new Error("Unable to prepare the dedicated Firefox profile with the LOCAL-TEST CA. Confirm Firefox and certutil are available.", { cause: error });
  }
}
