import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

export default async function globalTeardown() {
  const profileDirectory = process.env.LOCAL_TEST_FIREFOX_PROFILE;
  if (!profileDirectory) return;

  const allowedRuntimeDirectory = resolve(process.env.XDG_RUNTIME_DIR || tmpdir());
  const resolvedProfileDirectory = resolve(profileDirectory);
  if (resolvedProfileDirectory.startsWith(`${allowedRuntimeDirectory}/vct-local-test-firefox-`)) {
    rmSync(resolvedProfileDirectory, { recursive: true, force: true });
  }
}
