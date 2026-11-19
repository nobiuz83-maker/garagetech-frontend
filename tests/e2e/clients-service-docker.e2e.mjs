import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const credentialsPath = process.env.VICARTECH_COPY_CREDENTIALS;
const playwrightModule = process.env.VICARTECH_PLAYWRIGHT_MODULE;
const artifactDirectory = process.env.VICARTECH_COPY_ARTIFACTS;
if (!credentialsPath || !playwrightModule || !artifactDirectory) {
  throw new Error("Docker-copy validation requires private credentials, Playwright and an external artifact directory.");
}
const credentials = JSON.parse(await readFile(credentialsPath, "utf8"));
assert.equal(credentials.environment, "docker-copy");
assert.equal(credentials.database, "vicartech_db");
const frontendUrl = "http://localhost:5175";
const backendUrl = frontendUrl;
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ locale: "fr-CA", acceptDownloads: true });
const otherContext = await browser.newContext({ locale: "fr-CA" });
const page = await context.newPage();
const otherPage = await otherContext.newPage();
page.setDefaultTimeout(20000);
const browserErrors = [];
page.on("pageerror", (error) => browserErrors.push(error.message));
const scenarioId = `${credentials.runId}-${randomUUID().slice(0, 8)}`;
const report = { runId: scenarioId, checks: {}, identifiers: {}, status: "running" };
await mkdir(artifactDirectory, { recursive: true, mode: 0o700 });

async function request(browserPage, path, method = "GET", body, withCsrf = true) {
  if (!withCsrf) {
    // Laravel 13 accepts same-origin Fetch Metadata. Simulate an untrusted origin
    // with the real session cookie to verify its CSRF-token fallback as well.
    const response = await browserPage.context().request.fetch(`${backendUrl}${path}`, {
      method,
      headers: { Accept: "application/json", Origin: frontendUrl, "Sec-Fetch-Site": "cross-site", "X-Requested-With": "XMLHttpRequest" },
      ...(body === undefined ? {} : { data: body }),
    });
    return { status: response.status(), body: await response.json().catch(() => null), environment: response.headers()["x-vicartech-environment"] };
  }
  return browserPage.evaluate(async ({ backendUrl, path, method, body, withCsrf }) => {
    const csrfCookie = document.cookie.split("; ").find((cookie) => cookie.startsWith("XSRF-TOKEN="));
    const response = await fetch(`${backendUrl}${path}`, {
      method, credentials: "include",
      headers: {
        Accept: "application/json", "X-Requested-With": "XMLHttpRequest",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(withCsrf && csrfCookie ? { "X-XSRF-TOKEN": decodeURIComponent(csrfCookie.slice("XSRF-TOKEN=".length)) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json().catch(() => null), environment: response.headers.get("X-Vicartech-Environment") };
  }, { backendUrl, path, method, body, withCsrf });
}
const vehicleInput = (make = "Toyota", model = "Corolla") => ({ make, model, year: 2020, vin: "", licensePlate: `PH5-${scenarioId}`, data: { schemaVersion: 1, engine: { fuelType: "gasoline", engineCode: "PH5-ORIGINAL" }, tires: { front: "205/55R16" } } });
const clientInput = (label) => ({ firstName: "PhaseFive", lastName: `${label}-${scenarioId}`, phone: "", email: "", data: { schemaVersion: 1, preferences: { language: "fr" }, additionalInformation: { notes: "Docker-only validation" } }, vehicles: [vehicleInput()] });
async function expectStatus(browserPage, path, expected, method = "GET", body, withCsrf = true) {
  const response = await request(browserPage, path, method, body, withCsrf);
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(response.body)}`);
  return response.body;
}

try {
  await page.goto(`${frontendUrl}/clients`);
  const health = await request(page, "/api/health");
  assert.equal(health.environment, "docker-copy", "Refusing to test an endpoint without the Docker-copy environment marker.");
  assert.equal(health.status, 200);
  await expectStatus(page, "/api/v1/clients", 401);
  const owner = credentials.accounts.find((account) => account.role === "owner");
  const other = credentials.accounts.find((account) => account.role === "other");
  await expectStatus(page, "/login", 419, "POST", { email: owner.email, password: owner.password }, false);
  await expectStatus(page, "/sanctum/csrf-cookie", 204);
  await expectStatus(page, "/login", 422, "POST", { email: owner.email, password: randomUUID() });
  await page.getByLabel("Courriel", { exact: false }).fill(owner.email);
  await page.getByLabel("Mot de passe", { exact: false }).fill(owner.password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.getByRole("button", { name: "Ajouter un client", exact: true }).waitFor();
  const session = (await context.cookies()).find((cookie) => cookie.name === "vicartech-copy-session");
  assert.ok(session?.httpOnly);
  assert.equal(session.sameSite, "Lax");
  await expectStatus(page, "/api/user", 200);
  await expectStatus(page, "/api/v1/clients", 419, "POST", clientInput("NoCsrf"), false);
  report.checks.realReactLoginCookiesCsrf = true;

  await expectStatus(page, "/api/v1/clients", 422, "POST", {});
  await expectStatus(page, "/api/v1/clients", 422, "POST", { ...clientInput("InvalidJson"), data: { schemaVersion: 2 } });
  await expectStatus(page, "/api/v1/clients", 422, "POST", { ...clientInput("DuplicateSql"), data: { schemaVersion: 1, firstName: "NotAllowed" } });
  const client = (await expectStatus(page, "/api/v1/clients", 201, "POST", clientInput("Owner"))).data;
  assert.equal(client.vehicles.length, 1);
  const firstVehicle = client.vehicles[0];
  assert.equal(firstVehicle.clientId, client.id);
  await expectStatus(page, `/api/v1/clients/${client.id}`, 200);
  const updated = (await expectStatus(page, `/api/v1/clients/${client.id}`, 200, "PATCH", { firstName: "PhaseFiveUpdated", data: { schemaVersion: 1, preferences: { preferredContactMethod: "email" } } })).data;
  assert.equal(updated.data.preferences.language, "fr");
  assert.equal(updated.data.preferences.preferredContactMethod, "email");
  const search = await expectStatus(page, `/api/v1/clients?search=${encodeURIComponent(client.lastName)}`, 200);
  assert.equal(search.data.length, 1);
  report.checks.clientCreateReadUpdateSearchValidation = true;

  const secondVehicle = (await expectStatus(page, "/api/v1/vehicles", 201, "POST", { ...vehicleInput("Honda", "Civic"), clientId: client.id })).data;
  const thirdVehicle = (await expectStatus(page, "/api/v1/vehicles", 201, "POST", { ...vehicleInput("Mazda", "3"), clientId: client.id })).data;
  assert.equal((await expectStatus(page, `/api/v1/clients/${client.id}/vehicles`, 200)).data.length, 3);
  const updatedVehicle = (await expectStatus(page, `/api/v1/vehicles/${firstVehicle.id}`, 200, "PATCH", { data: { schemaVersion: 1, engine: { fuelType: "diesel" } } })).data;
  assert.equal(updatedVehicle.data.engine.engineCode, "PH5-ORIGINAL");
  assert.equal(updatedVehicle.data.engine.fuelType, "diesel");
  assert.equal(updatedVehicle.data.tires.front, "205/55R16");
  await expectStatus(page, "/api/v1/vehicles", 422, "POST", { ...vehicleInput(), year: 1800, clientId: client.id });
  await expectStatus(page, `/api/v1/vehicles/${firstVehicle.id}`, 422, "PATCH", { data: { schemaVersion: 1, engine: { unexpected: true } } });
  report.checks.multipleVehiclesAndHybridJsonValidation = true;

  await otherPage.goto(`${frontendUrl}/clients`);
  await expectStatus(otherPage, "/sanctum/csrf-cookie", 204);
  await expectStatus(otherPage, "/login", 204, "POST", { email: other.email, password: other.password });
  const foreignClient = (await expectStatus(otherPage, "/api/v1/clients", 201, "POST", clientInput("Other"))).data;
  await expectStatus(otherPage, `/api/v1/clients/${client.id}`, 403);
  await expectStatus(otherPage, `/api/v1/vehicles/${firstVehicle.id}`, 403);
  await expectStatus(otherPage, `/api/v1/clients/${client.id}`, 403, "PATCH", { firstName: "Forbidden" });
  await expectStatus(otherPage, `/api/v1/clients/${client.id}`, 403, "DELETE");
  await expectStatus(otherPage, "/api/v1/vehicles", 404, "POST", { ...vehicleInput(), clientId: client.id });
  assert.equal((await expectStatus(otherPage, `/api/v1/vehicles?clientId=${client.id}`, 200)).data.length, 0);
  await expectStatus(page, `/api/v1/vehicles/${firstVehicle.id}`, 422, "PATCH", { clientId: foreignClient.id });
  report.checks.crossAccountIsolationAndAssociationRejection = true;

  await expectStatus(page, `/api/v1/vehicles/${thirdVehicle.id}`, 204, "DELETE");
  await expectStatus(page, `/api/v1/vehicles/${thirdVehicle.id}`, 404);
  await expectStatus(page, `/api/v1/vehicles/${secondVehicle.id}`, 204, "DELETE");
  await expectStatus(page, `/api/v1/vehicles/${firstVehicle.id}`, 422, "DELETE");
  const archived = (await expectStatus(page, "/api/v1/clients", 201, "POST", clientInput("Archived"))).data;
  await expectStatus(page, `/api/v1/clients/${archived.id}`, 204, "DELETE");
  await expectStatus(page, `/api/v1/clients/${archived.id}`, 404);
  await expectStatus(page, `/api/v1/vehicles/${archived.vehicles[0].id}`, 404);
  report.checks.archiveAndLastVehicleRule = true;

  await page.getByRole("button", { name: "Actualiser les données", exact: true }).click();
  await page.getByText(`PhaseFiveUpdated ${client.lastName}`, { exact: true }).waitFor();
  report.checks.reactRepositoryReadsDockerData = true;
  const importedClientId = randomUUID();
  const importedVehicleId = randomUUID();
  const localClients = JSON.stringify([{ id: importedClientId, firstName: "Imported", lastName: `Phase5-${scenarioId}`, phone: "", email: "", createdAt: "2024-01-02T03:04:05.123Z", previousNotes: "preserved" }]);
  const localVehicles = JSON.stringify([{ id: importedVehicleId, clientId: importedClientId, make: "Subaru", model: "Impreza", year: 2020, vin: "", licensePlate: "PH5-IMPORT", createdAt: "2024-01-02T03:04:05.123Z" }]);
  const localAppointments = JSON.stringify([{ id: randomUUID(), clientId: importedClientId, vehicleId: importedVehicleId }]);
  await page.evaluate((values) => {
    localStorage.setItem("garagetech.clients", values.localClients);
    localStorage.setItem("garagetech.vehicles", values.localVehicles);
    localStorage.setItem("garagetech.appointments", values.localAppointments);
  }, { localClients, localVehicles, localAppointments });
  for (const [index, expectedText] of [/Clients créés : 1 ; déjà présents : 0/, /Clients créés : 0 ; déjà présents : 1/].entries()) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Importer les clients et véhicules de ce navigateur", exact: true }).click();
    const download = await downloadPromise;
    const backupPath = `${artifactDirectory}/import-${index}.json`;
    await download.saveAs(backupPath);
    await chmod(backupPath, 0o600);
    await page.getByText(expectedText).waitFor();
    assert.equal(JSON.parse(await readFile(backupPath, "utf8")).clients[0].previousNotes, "preserved");
  }
  assert.deepEqual(await page.evaluate(() => ({ localClients: localStorage.getItem("garagetech.clients"), localVehicles: localStorage.getItem("garagetech.vehicles"), localAppointments: localStorage.getItem("garagetech.appointments") })), { localClients, localVehicles, localAppointments });
  const imported = (await expectStatus(page, `/api/v1/clients/${importedClientId}`, 200)).data;
  assert.equal(imported.data.legacyProperties.previousNotes, "preserved");
  assert.equal(imported.vehicles[0].id, importedVehicleId);
  await expectStatus(otherPage, "/api/v1/clients/import", 409, "POST", { clients: JSON.parse(localClients), vehicles: JSON.parse(localVehicles) });
  report.checks.backupImportIdempotencyAndLocalStoragePreserved = true;
  report.identifiers = { clientId: client.id, vehicleId: firstVehicle.id, archivedClientId: archived.id, archivedVehicleIds: [secondVehicle.id, thirdVehicle.id, archived.vehicles[0].id], importedClientId, importedVehicleId, foreignClientId: foreignClient.id };

  await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
  await page.getByRole("button", { name: "Se connecter", exact: true }).waitFor();
  await expectStatus(page, "/api/user", 401);
  await expectStatus(page, "/api/v1/vehicles", 401);
  await expectStatus(otherPage, "/logout", 204, "POST");
  assert.deepEqual(browserErrors, []);
  report.checks.logoutInvalidatesSession = true;
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.failure = error.message;
  await page.screenshot({ path: `${artifactDirectory}/failure.png` }).catch(() => undefined);
  throw error;
} finally {
  await writeFile(`${artifactDirectory}/report.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  await browser.close();
  console.log(JSON.stringify({ status: report.status, checks: report.checks, report: `${artifactDirectory}/report.json` }));
}
