import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const project = process.env.VICARTECH_AUTH_VALIDATION_PROJECT;
const credentialsPath = process.env.VICARTECH_E2E_CREDENTIALS;
const playwrightModule = process.env.VICARTECH_PLAYWRIGHT_MODULE;
const reportPath = process.env.VICARTECH_AUTH_VALIDATION_REPORT;
const frontendUrl = process.env.VICARTECH_E2E_FRONTEND_URL ?? 'http://localhost:5192';
assert.ok(project?.startsWith('vicartech-auth-e2e-'), 'A dedicated auth-e2e stack is required');
assert.ok(credentialsPath && playwrightModule && reportPath, 'Private credentials, Playwright and a report path are required');
assert.ok(['localhost', '127.0.0.1'].includes(new URL(frontendUrl).hostname));
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const accounts = JSON.parse(await readFile(credentialsPath, 'utf8')).accounts;
const report = { startedAt: new Date().toISOString(), project, checks: [], pageErrors: [] };

function container(service) {
  const name = `${project}-${service}-1`;
  const metadata = JSON.parse(execFileSync('docker', ['inspect', name], { encoding: 'utf8' }))[0];
  assert.equal(metadata.Config.Labels['com.docker.compose.project'], project);
  assert.ok(metadata.Mounts.every((mount) => mount.Type !== 'volume' || mount.Name.startsWith(`${project}_`)));
  return name;
}

function record(name, passed, detail) {
  report.checks.push({ name, status: passed ? 'passed' : 'failed', ...(detail ? { detail } : {}) });
}

async function requestFromBrowser(page, path, method = 'GET', withCsrf = true) {
  return page.evaluate(async ({ path, method, withCsrf }) => {
    const token = document.cookie.split('; ').find((entry) => entry.startsWith('XSRF-TOKEN='));
    const response = await fetch(path, {
      method, credentials: 'include',
      headers: { Accept: 'application/json', ...(withCsrf && token ? { 'X-XSRF-TOKEN': decodeURIComponent(token.slice('XSRF-TOKEN='.length)) } : {}) },
    });
    return response.status;
  }, { path, method, withCsrf });
}

async function signIn(page, account) {
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  await page.getByLabel('Courriel', { exact: false }).fill(account.email);
  await page.getByLabel('Mot de passe', { exact: false }).fill(account.password);
  const loginResponse = page.waitForResponse((response) => response.url().endsWith('/login') && response.request().method() === 'POST');
  const businessResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/clients');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  return { loginStatus: (await loginResponse).status(), businessStatus: (await businessResponse).status() };
}

const browser = await chromium.launch({ headless: true, ...(process.env.VICARTECH_CHROMIUM_EXECUTABLE ? { executablePath: process.env.VICARTECH_CHROMIUM_EXECUTABLE } : {}) });
try {
  for (const service of ['database', 'gateway', 'auth-service', 'clients-service', 'appointments-service']) container(service);
  for (const [accountIndex, account] of accounts.entries()) {
    const prefix = `account-${accountIndex + 1}`;
    const context = await browser.newContext({ locale: 'fr-CA' });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => report.pageErrors.push(error.name));
    try {
      await page.goto(`${frontendUrl}/clients`);
      await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
      assert.equal(await requestFromBrowser(page, '/api/user'), 401);
      record(`${prefix}: unauthorized identity route`, true);
      const anonymousBusinessStatus = await requestFromBrowser(page, '/api/v1/clients');
      record(`${prefix}: anonymous business route reaches authentication middleware`, anonymousBusinessStatus === 401, `HTTP ${anonymousBusinessStatus}`);
      const { loginStatus, businessStatus } = await signIn(page, account);
      assert.equal(loginStatus, 204);
      record(`${prefix}: React login form authenticates with AuthService`, true);
      record(`${prefix}: React opens protected business screen`, businessStatus === 200, `GET /api/v1/clients: HTTP ${businessStatus}`);
      const cookies = await context.cookies();
      const sessionCookie = cookies.find((cookie) => cookie.name === 'vicartech-auth-session');
      const csrfCookie = cookies.find((cookie) => cookie.name === 'XSRF-TOKEN');
      assert.ok(sessionCookie?.httpOnly && sessionCookie.sameSite === 'Lax' && sessionCookie.path === '/' && sessionCookie.domain === 'localhost');
      assert.ok(csrfCookie && !csrfCookie.httpOnly);
      assert.equal(await page.evaluate(() => document.cookie.includes('vicartech-auth-session=')), false);
      record(`${prefix}: session HttpOnly, host/path/SameSite and readable CSRF cookie`, true);
      report.checks.push({ name: `${prefix}: production HTTPS/Secure verification`, status: 'blocked', detail: 'Local HTTP origin; Secure=false is intentional. The production HTTPS origin is not configured.' });
      assert.equal(await requestFromBrowser(page, '/api/user'), 200);
      const sessionBeforeReload = sessionCookie.value;
      const reloadedIdentity = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/user');
      await page.reload();
      assert.equal((await reloadedIdentity).status(), 200);
      record(`${prefix}: browser reload preserves Auth identity`, true);
      const untrustedWrite = await context.request.post(`${frontendUrl}/logout`);
      assert.equal(untrustedWrite.status(), 419);
      const attackPage = await context.newPage();
      await attackPage.goto(frontendUrl.replace('localhost', '127.0.0.1'));
      const attackResponse = attackPage.waitForResponse((response) => new URL(response.url()).pathname === '/logout');
      await attackPage.evaluate(async (target) => {
        await fetch(`${target}/logout`, { method: 'POST', mode: 'no-cors', credentials: 'include' });
      }, frontendUrl);
      assert.equal((await attackResponse).status(), 419);
      await attackPage.close();
      assert.equal(await requestFromBrowser(page, '/api/user'), 200);
      record(`${prefix}: missing token without trusted Fetch Metadata and cross-site browser write rejected`, true);
      const logoutButton = page.getByRole('button', { name: 'Se déconnecter', exact: true });
      record(`${prefix}: React logout control available`, await logoutButton.count() === 1, 'Business bootstrap failure prevents the ready screen and its logout button');

      if (accountIndex === 0) {
        for (const service of ['database', 'auth-service', 'gateway', 'clients-service', 'appointments-service']) {
          execFileSync('docker', ['restart', container(service)], { stdio: 'pipe' });
        }
        let status;
        for (let attempt = 0; attempt < 40; attempt += 1) {
          status = await requestFromBrowser(page, '/api/user');
          if (status === 200) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
        assert.equal(status, 200);
        record(`${prefix}: actual browser session survives all clone container restarts`, true);
        execFileSync('docker', ['pause', container('auth-service')], { stdio: 'pipe' });
        try {
          assert.equal(await requestFromBrowser(page, '/api/user'), 503);
          const outageResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/user');
          await page.reload();
          assert.equal((await outageResponse).status(), 503);
          await page.getByRole('alert').waitFor();
          assert.equal(await page.getByRole('button', { name: 'Se connecter', exact: true }).count(), 0);
          record(`${prefix}: Auth outage returns 503 and React does not report session expiration`, true);
        } finally {
          execFileSync('docker', ['unpause', container('auth-service')], { stdio: 'pipe' });
        }
      }
      // Exercise the application's real HTTP client even when the full screen is blocked.
      await page.evaluate(async () => { const client = await import('/src/app/api/httpClient.ts'); await client.logout(); });
      assert.equal(await requestFromBrowser(page, '/api/user'), 401);
      const replay = await context.request.get(`${frontendUrl}/api/user`, { headers: { Cookie: `vicartech-auth-session=${sessionBeforeReload}` } });
      assert.equal(replay.status(), 401);
      record(`${prefix}: React HTTP client logout invalidates old session`, true);
      await page.reload();
      await signIn(page, account);
      const database = container('database');
      const expire = 'MYSQL_PWD="$(cat /run/secrets/stage1_root_password)" mariadb -uroot -e "UPDATE auth_db.sessions SET last_activity=UNIX_TIMESTAMP()-121*60"';
      execFileSync('docker', ['exec', database, 'sh', '-c', expire], { stdio: 'pipe' });
      const expiredResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/user');
      await page.reload();
      assert.equal((await expiredResponse).status(), 401);
      await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
      record(`${prefix}: expired database session returns 401 and React requests sign-in`, true);
    } finally { await context.close(); }
  }
  record('No uncaught browser application errors', report.pageErrors.length === 0);
} catch (error) {
  let message = error.message;
  for (const account of accounts) {
    message = message.replaceAll(account.email, '<test-account>').replaceAll(account.password, '<redacted>');
  }
  record('Scenario execution', false, `${error.name}: ${message}`);
} finally {
  await browser.close();
  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.filter((check) => check.status === 'passed').length;
  report.failed = report.checks.filter((check) => check.status === 'failed').length;
  report.blocked = report.checks.filter((check) => check.status === 'blocked').length;
  await writeFile(reportPath, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ passed: report.passed, failed: report.failed, blocked: report.blocked, reportPath }));
  process.exitCode = report.failed > 0 ? 1 : 0;
}
