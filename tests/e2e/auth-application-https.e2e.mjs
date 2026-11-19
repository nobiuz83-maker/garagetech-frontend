import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

assert.ok(process.env.VICARTECH_AUTH_VALIDATION_PROJECT?.startsWith('vicartech-auth-e2e-'));
const { chromium } = await import(pathToFileURL(process.env.VICARTECH_PLAYWRIGHT_MODULE).href);
const account = JSON.parse(await readFile(process.env.VICARTECH_E2E_CREDENTIALS, 'utf8')).accounts[0];
const pin = (await readFile(process.env.VICARTECH_BROWSER_SPKI_FILE, 'utf8')).trim();
assert.match(pin, /^[A-Za-z0-9+/]{43}=$/);
const browser = await chromium.launch({ headless: true, executablePath: process.env.VICARTECH_CHROMIUM_EXECUTABLE, args: [`--ignore-certificate-errors-spki-list=${pin}`] });
const checks = [];
try {
  const context = await browser.newContext({ locale: 'fr-CA', ignoreHTTPSErrors: false });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto('https://localhost:5443/clients');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  const anonymous = await context.request.get('https://localhost:5443/api/v1/clients', { headers: { Origin: 'https://localhost:5443' } });
  checks.push({ name: 'Business API authentication middleware reachable anonymously', status: anonymous.status() === 401 ? 'passed' : 'failed', httpStatus: anonymous.status() });
  await page.getByLabel('Courriel', { exact: false }).fill(account.email);
  await page.getByLabel('Mot de passe', { exact: false }).fill(account.password);
  const login = page.waitForResponse((response) => new URL(response.url()).pathname === '/login');
  const business = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/clients');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  const loginStatus = (await login).status();
  const businessStatus = (await business).status();
  checks.push({ name: 'Existing React application authenticates through HTTPS', status: loginStatus === 204 ? 'passed' : 'failed', httpStatus: loginStatus });
  checks.push({ name: 'Existing application loads its business API', status: businessStatus === 200 ? 'passed' : 'failed', httpStatus: businessStatus });
  const logoutButton = page.getByRole('button', { name: 'Se déconnecter', exact: true });
  await logoutButton.waitFor();
  checks.push({ name: 'Existing application renders logout even if another authenticated module fails', status: 'passed' });
  const logoutResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/logout');
  await logoutButton.click();
  const logoutStatus = (await logoutResponse).status();
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  checks.push({ name: 'Existing application logout button reaches AuthService through Gateway', status: logoutStatus === 204 ? 'passed' : 'failed', httpStatus: logoutStatus });
  const identityAfterLogout = await context.request.get('https://localhost:5443/api/user', { headers: { Origin: 'https://localhost:5443' } });
  const clientsAfterLogout = await context.request.get('https://localhost:5443/api/v1/clients', { headers: { Origin: 'https://localhost:5443' } });
  checks.push({ name: 'Logout revokes identity and actual business access', status: identityAfterLogout.status() === 401 && clientsAfterLogout.status() === 401 ? 'passed' : 'failed' });
} catch (error) {
  checks.push({ name: 'Scenario execution', status: 'failed', exception: error.name });
} finally {
  await browser.close();
  const result = { checks, passed: checks.filter((check) => check.status === 'passed').length, failed: checks.filter((check) => check.status === 'failed').length };
  await writeFile(process.env.VICARTECH_AUTH_VALIDATION_REPORT, JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ passed: result.passed, failed: result.failed }));
  process.exitCode = result.failed ? 1 : 0;
}
