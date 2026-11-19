import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const credentialsPath = process.env.VICARTECH_COPY_CREDENTIALS;
const playwrightModule = process.env.VICARTECH_PLAYWRIGHT_MODULE;
const artifactDirectory = process.env.VICARTECH_COPY_ARTIFACTS;
const resume = process.argv.includes('--resume');
if (!credentialsPath || !playwrightModule || !artifactDirectory || (!resume && process.env.VICARTECH_PHASE6_ACTIVATION_APPROVED !== 'yes')) {
  throw new Error('Activation tests require explicit approval, private Docker-copy credentials, temporary Playwright and a private artifact directory.');
}
const credentials = JSON.parse(await readFile(credentialsPath, 'utf8'));
assert.equal(credentials.environment, 'docker-copy');
assert.equal(credentials.database, 'vicartech_db');
const clientOwnerRole = process.env.VICARTECH_PHASE6_CLIENT_ACCOUNT_ROLE ?? 'owner';
const clientOwner = credentials.accounts.find((account) => account.role === clientOwnerRole);
const otherAccount = credentials.accounts.find((account) => account.role !== clientOwnerRole);
assert(clientOwner && otherAccount);
const frontendUrl = 'http://localhost:5173';
const clientId = '01a1d52e-c659-7245-9951-0c84b0dfa914';
await mkdir(artifactDirectory, { recursive: true, mode: 0o700 });
const statePath = `${artifactDirectory}/appointment-state.json`;
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ locale: 'fr-CA', viewport: { width: 1440, height: 1100 } });
const page = await context.newPage();
page.setDefaultTimeout(25_000);
const browserErrors = [];
const serverErrors = [];
const importRequests = [];
page.on('pageerror', (error) => browserErrors.push(error.message));
page.on('response', (response) => {
  if (response.status() >= 500 && response.url().includes('/api/')) serverErrors.push({ status: response.status(), path: new URL(response.url()).pathname });
});
page.on('request', (request) => { if (new URL(request.url()).pathname.endsWith('/import')) importRequests.push(request.url()); });
const localSentinel = JSON.stringify([{ id: randomUUID(), description: 'SYNTHETIC_LOCAL_SENTINEL_DO_NOT_IMPORT' }]);
await context.addInitScript((sentinel) => {
  if (localStorage.getItem('garagetech.appointments') === null) localStorage.setItem('garagetech.appointments', sentinel);
}, localSentinel);

async function signIn(account) {
  await page.goto(`${frontendUrl}/appointments`);
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  await page.getByLabel(/Courriel/).fill(account.email);
  await page.getByLabel(/Mot de passe/).fill(account.password);
  const loginResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/login' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  assert.equal((await loginResponse).status(), 204);
  await page.getByRole('button', { name: 'Ajouter un rendez-vous', exact: true }).waitFor();
}

async function readApi(path) {
  return page.evaluate(async (requestPath) => {
    const response = await fetch(requestPath, { credentials: 'include', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
    return { status: response.status, body: await response.json() };
  }, path);
}

async function filterAppointment(marker) {
  await page.getByLabel('Rechercher', { exact: true }).fill(marker);
}

async function inspectDetails(state) {
  await filterAppointment(state.marker);
  await page.getByRole('button', { name: 'Détails', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(state.updatedDescription, { exact: false }).waitFor();
  await dialog.getByText('Vérification UI phase 6 autorisée', { exact: false }).waitFor();
  await dialog.getByRole('button', { name: 'Fermer', exact: true }).click();
}

async function signOut() {
  await page.getByRole('button', { name: 'Se déconnecter', exact: true }).click();
  await page.getByRole('button', { name: 'Se connecter', exact: true }).waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
}

const report = { startedAt: new Date().toISOString(), frontendUrl, database: 'vicartech_db', resume, checks: {} };
try {
  const health = await context.request.get(`${frontendUrl}/api/health`);
  assert.equal(health.status(), 200);
  assert.equal(health.headers()['x-vicartech-environment'], 'docker-copy');
  await signIn(clientOwner);
  report.checks.signIn = true;
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name === 'vicartech-copy-session');
  assert(sessionCookie?.httpOnly && sessionCookie.sameSite === 'Lax');
  report.checks.httpOnlySession = true;
  const client = await readApi(`/api/v1/clients/${clientId}`);
  assert.equal(client.status, 200);
  assert.equal(client.body.data.vehicles.length, 2);
  assert(client.body.data.vehicles.some((vehicle) => vehicle.make.toLowerCase() === 'mazda' && vehicle.model === '3' && vehicle.year === 2025));
  assert(client.body.data.vehicles.some((vehicle) => vehicle.make.toLowerCase() === 'honda' && vehicle.model.toLowerCase() === 'civic' && vehicle.year === 2026));
  report.checks.existingVehicles = true;
  let state;
  if (resume) {
    state = JSON.parse(await readFile(statePath, 'utf8'));
    await inspectDetails(state);
    const persisted = await readApi(`/api/v1/appointments/${state.appointmentId}`);
    assert.equal(persisted.status, 200);
    assert.equal(persisted.body.data.description, state.updatedDescription);
    assert.equal(persisted.body.data.status, 'cancelled');
    assert.equal(persisted.body.data.version, 3);
    report.checks.persistedAfterContainerRestart = true;
  } else {
    state = { marker: `TEST PHASE6 ACTIVATION ${randomUUID().slice(0, 8)}`, date: '2030-01-15', clientId };
    state.updatedDescription = `${state.marker} — modification vérifiée`;
    await page.getByRole('button', { name: 'Ajouter un rendez-vous', exact: true }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: /Client/ }).click();
    await page.getByRole('option', { name: /jean\s+treamblay/i }).click();
    await dialog.getByRole('combobox', { name: /Véhicule/ }).click();
    await page.getByRole('option', { name: /mazda\s+3/i }).click();
    await dialog.getByRole('combobox', { name: /Type de service/ }).fill('Oil');
    await page.getByRole('option', { name: "Changement d'huile moteur", exact: true }).click();
    await dialog.getByLabel(/^Date/).fill(state.date);
    await dialog.getByLabel(/Description des travaux/).fill(state.marker);
    const createdResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/appointments' && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const created = await createdResponse;
    assert.equal(created.status(), 201);
    const appointment = (await created.json()).data;
    state.appointmentId = appointment.id;
    state.vehicleId = appointment.vehicleId;
    await writeFile(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
    await dialog.waitFor({ state: 'hidden' });
    report.checks.createdThroughReact = true;
    await filterAppointment(state.marker);
    await page.getByRole('button', { name: 'Détails', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByText(state.marker, { exact: false }).waitFor();
    report.checks.consultedThroughReact = true;
    await dialog.getByRole('button', { name: 'Modifier', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Description des travaux/).fill(state.updatedDescription);
    await dialog.getByLabel('Notes', { exact: true }).fill('Vérification UI phase 6 autorisée');
    const updatedResponse = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/v1/appointments/${state.appointmentId}` && response.request().method() === 'PUT');
    await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    assert.equal((await updatedResponse).status(), 200);
    await dialog.waitFor({ state: 'hidden' });
    report.checks.modifiedThroughReact = true;
    await page.reload();
    await page.getByRole('button', { name: 'Ajouter un rendez-vous', exact: true }).waitFor();
    await inspectDetails(state);
    report.checks.persistedAfterReload = true;
    const cancelledResponse = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/v1/appointments/${state.appointmentId}/cancel` && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Annuler le rendez-vous', exact: true }).click();
    const cancelled = await cancelledResponse;
    assert.equal(cancelled.status(), 200);
    assert.equal((await cancelled.json()).data.status, 'cancelled');
    await page.getByText('Annulé', { exact: true }).waitFor();
    report.checks.cancelledThroughReact = true;
    await page.reload();
    await page.getByRole('button', { name: 'Ajouter un rendez-vous', exact: true }).waitFor();
    await inspectDetails(state);
    await page.getByText('Annulé', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('garagetech.appointments')), localSentinel);
    assert.equal(importRequests.length, 0);
    report.checks.noLocalStorageImport = true;
    report.checks.localStoragePreserved = true;
    await page.screenshot({ path: `${artifactDirectory}/appointment-cancelled.png`, fullPage: true });
    await signOut();
    await signIn(otherAccount);
    const denied = await readApi(`/api/v1/appointments/${state.appointmentId}`);
    assert.equal(denied.status, 403);
    const otherAppointments = await readApi('/api/v1/appointments');
    assert.equal(otherAppointments.status, 200);
    assert(!otherAppointments.body.data.some((record) => record.id === state.appointmentId));
    report.checks.accountIsolation = true;
  }
  await signOut();
  report.checks.signOut = true;
  assert.equal(browserErrors.length, 0, browserErrors.join('\n'));
  assert.equal(serverErrors.length, 0, JSON.stringify(serverErrors));
  report.checks.noBrowserErrors = true;
  report.checks.noServerErrors = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(`${artifactDirectory}/${resume ? 'resume-report' : 'browser-report'}.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  await page.screenshot({ path: `${artifactDirectory}/failure.png`, fullPage: true }).catch(() => {});
  let message = error instanceof Error ? error.stack ?? error.message : String(error);
  for (const account of credentials.accounts) message = message.replaceAll(account.password, '[REDACTED]');
  await writeFile(`${artifactDirectory}/failure.txt`, message, { mode: 0o600 });
  console.error(message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
