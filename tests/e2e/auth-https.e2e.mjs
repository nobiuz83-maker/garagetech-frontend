import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const project = process.env.VICARTECH_AUTH_VALIDATION_PROJECT;
const credentialsPath = process.env.VICARTECH_E2E_CREDENTIALS;
const reportPath = process.env.VICARTECH_AUTH_VALIDATION_REPORT;
const playwrightModule = process.env.VICARTECH_PLAYWRIGHT_MODULE;
const frontendUrl = 'https://localhost:5443';
const entryPoint = `${frontendUrl}/tests/e2e/fixtures/auth-validation.html`;
assert.ok(project?.startsWith('vicartech-auth-e2e-') && credentialsPath && reportPath && playwrightModule);
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const accounts = JSON.parse(await readFile(credentialsPath, 'utf8')).accounts;
const report = { project, startedAt: new Date().toISOString(), checks: [] };
const launchOptions = { headless: true, executablePath: process.env.VICARTECH_CHROMIUM_EXECUTABLE };
const certificatePin = (await readFile(process.env.VICARTECH_BROWSER_SPKI_FILE, 'utf8')).trim();
assert.match(certificatePin, /^[A-Za-z0-9+/]{43}=$/);

function container(service) {
  const name = `${project}-${service}-1`;
  const metadata = JSON.parse(execFileSync('docker', ['inspect', name], { encoding: 'utf8' }))[0];
  assert.equal(metadata.Config.Labels['com.docker.compose.project'], project);
  assert.ok(metadata.Mounts.every((mount) => mount.Type !== 'volume' || mount.Name.startsWith(`${project}_`)));
  return name;
}

function passed(name) { report.checks.push({ name, status: 'passed' }); }

async function signIn(page, account) {
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  await page.getByLabel('Courriel').fill(account.email);
  await page.getByLabel('Mot de passe').fill(account.password);
  const response = page.waitForResponse((item) => new URL(item.url()).pathname === '/login');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  assert.equal((await response).status(), 204);
  await page.getByTestId('authenticated-subject').waitFor();
}

const untrustedBrowser = await chromium.launch(launchOptions);
try {
  const page = await untrustedBrowser.newPage();
  await assert.rejects(() => page.goto(entryPoint), /ERR_CERT_AUTHORITY_INVALID/);
  passed('Untrusted local HTTPS certificate is rejected without the specific validation pin');
} finally { await untrustedBrowser.close(); }

const browser = await chromium.launch({ ...launchOptions, args: [`--ignore-certificate-errors-spki-list=${certificatePin}`] });
try {
  for (const service of ['database', 'gateway', 'auth-service']) container(service);
  const observedSubjects = [];
  for (const [index, account] of accounts.entries()) {
    const label = `account-${index + 1}`;
    const context = await browser.newContext({ locale: 'fr-CA', ignoreHTTPSErrors: false });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    try {
      await page.goto(entryPoint);
      await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
      assert.equal((await context.request.get(`${frontendUrl}/api/user`, { headers: { Origin: frontendUrl } })).status(), 401);
      passed(`${label}: anonymous protected route returns 401 over verified HTTPS`);
      await signIn(page, account);
      const subject = await page.getByTestId('authenticated-subject').textContent();
      observedSubjects.push(subject);
      passed(`${label}: React form, HTTPS Gateway and independent AuthService authenticate`);
      const cookies = await context.cookies();
      const session = cookies.find((cookie) => cookie.name === 'vicartech-auth-session');
      const csrf = cookies.find((cookie) => cookie.name === 'XSRF-TOKEN');
      assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Lax' && session.path === '/' && session.domain === 'localhost');
      assert.ok(csrf?.secure && !csrf.httpOnly && csrf.sameSite === 'Lax' && csrf.path === '/');
      assert.equal(await page.evaluate(() => document.cookie.includes('vicartech-auth-session=')), false);
      const browserStorage = await page.evaluate(() => JSON.stringify(localStorage));
      assert.ok(!browserStorage.includes(session.value) && !browserStorage.includes(account.password));
      passed(`${label}: Secure/HttpOnly/SameSite/host/path cookies; no session secret in JS storage`);
      await page.reload();
      assert.equal(await page.getByTestId('authenticated-subject').textContent(), subject);
      passed(`${label}: browser refresh preserves the correct session`);
      assert.equal((await context.request.post(`${frontendUrl}/logout`)).status(), 419);
      assert.equal((await context.request.post(`${frontendUrl}/logout`, { headers: { 'X-XSRF-TOKEN': 'invalid-token' } })).status(), 419);
      const attackPage = await context.newPage();
      await attackPage.goto(entryPoint.replace('localhost', '127.0.0.1'));
      const attackResponse = attackPage.waitForResponse((response) => new URL(response.url()).pathname === '/logout');
      await attackPage.evaluate(async (target) => {
        await fetch(`${target}/logout`, { method: 'POST', mode: 'no-cors', credentials: 'include', signal: AbortSignal.timeout(10_000) });
      }, frontendUrl);
      assert.equal((await attackResponse).status(), 419);
      await attackPage.close();
      assert.equal((await context.request.get(`${frontendUrl}/api/user`, { headers: { Origin: frontendUrl } })).status(), 200);
      passed(`${label}: missing/invalid CSRF and cross-origin browser logout rejected`);
      if (index === 0) {
        execFileSync('docker', ['pause', container('auth-service')], { stdio: 'pipe' });
        try {
          assert.equal((await context.request.get(`${frontendUrl}/api/user`, { headers: { Origin: frontendUrl } })).status(), 503);
          await page.reload();
          await page.getByRole('alert').waitFor();
          assert.match(await page.getByRole('alert').textContent(), /serveur est inaccessible/);
          passed(`${label}: Auth outage returns 503 and the translated availability error`);
        } finally { execFileSync('docker', ['unpause', container('auth-service')], { stdio: 'pipe' }); }
        await page.reload();
        await page.getByTestId('authenticated-subject').waitFor();
      }
      const logoutResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/logout');
      await page.getByRole('button', { name: 'Se déconnecter', exact: true }).click();
      assert.equal((await logoutResponse).status(), 204);
      await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
      assert.equal((await context.request.get(`${frontendUrl}/api/user`, { headers: { Origin: frontendUrl, Cookie: `vicartech-auth-session=${session.value}` } })).status(), 401);
      passed(`${label}: actual React logout button invalidates the session and its old cookie`);
      await page.reload();
      await signIn(page, account);
      const expire = 'MYSQL_PWD="$(cat /run/secrets/stage1_root_password)" mariadb -uroot -e "UPDATE auth_db.sessions SET last_activity=UNIX_TIMESTAMP()-121*60"';
      execFileSync('docker', ['exec', container('database'), 'sh', '-c', expire], { stdio: 'pipe' });
      await page.reload();
      await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
      assert.equal((await context.request.get(`${frontendUrl}/api/user`, { headers: { Origin: frontendUrl } })).status(), 401);
      passed(`${label}: configured idle expiration rejects the persisted synthetic session`);
    } finally { await context.close(); }
  }
  assert.equal(new Set(observedSubjects).size, 2);
  passed('The two fictional accounts retain distinct subjects');
} catch (error) {
  let message = error.message;
  for (const account of accounts) message = message.replaceAll(account.password, '<redacted>').replaceAll(account.email, '<test-account>');
  report.checks.push({ name: 'Scenario execution', status: 'failed', detail: `${error.name}: ${message}` });
} finally {
  await browser.close();
  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.filter((check) => check.status === 'passed').length;
  report.failed = report.checks.filter((check) => check.status === 'failed').length;
  await writeFile(reportPath, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ passed: report.passed, failed: report.failed }));
  process.exitCode = report.failed ? 1 : 0;
}
