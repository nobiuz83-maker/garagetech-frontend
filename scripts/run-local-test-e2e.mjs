import { spawn } from "node:child_process";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";

function readHiddenPassword() {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command from an interactive terminal to enter the LOCAL-TEST test-account password securely.");
  }

  return new Promise((resolve, reject) => {
    let password = "";
    let settled = false;

    stdout.write("Mot de passe du compte de test LOCAL-TEST: ");
    stdin.setRawMode(true);
    stdin.resume();

    function finish(error) {
      if (settled) return;
      settled = true;
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", handleInput);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    }

    function handleInput(chunk) {
      for (const character of chunk.toString("utf8")) {
        if (character === "\u0003") {
          finish(new Error("LOCAL-TEST browser validation was cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
          continue;
        }
        if (character >= " ") password += character;
      }
    }

    stdin.on("data", handleInput);
  });
}

let password = await readHiddenPassword();
if (password.length === 0) {
  throw new Error("The LOCAL-TEST test-account password cannot be empty.");
}

const playwrightCli = fileURLToPath(new URL("../node_modules/@playwright/test/cli.js", import.meta.url));
const childEnvironment = { ...process.env, LOCAL_TEST_E2E_PASSWORD: password };
password = undefined;

const testProcess = spawn(process.execPath, [playwrightCli, "test", "--config", "playwright.local-test.config.mjs"], {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  env: childEnvironment,
  stdio: "inherit",
});
delete childEnvironment.LOCAL_TEST_E2E_PASSWORD;

testProcess.on("error", (error) => {
  console.error(`Unable to start the LOCAL-TEST browser suite: ${error.message}`);
  process.exitCode = 1;
});
testProcess.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
