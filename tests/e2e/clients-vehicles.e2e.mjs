import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const playwrightModule = process.env.VICARTECH_PLAYWRIGHT_MODULE;
const credentialsPath = process.env.VICARTECH_E2E_CREDENTIALS;
const frontendUrl = process.env.VICARTECH_E2E_FRONTEND_URL ?? "http://localhost:5174";
const backendUrl = process.env.VICARTECH_E2E_BACKEND_URL ?? "http://localhost:8001";
const backendDirectory = process.env.VICARTECH_E2E_BACKEND_DIRECTORY ?? fileURLToPath(new URL("../../../garagetech-backend", import.meta.url));
const artifactDirectory = process.env.VICARTECH_E2E_ARTIFACTS ?? "/tmp/vicartech-browser-tests/artifacts";
if (!playwrightModule || !credentialsPath || !process.env.DB_DATABASE?.startsWith("vicartech_test_e2e_")) {
  throw new Error("The browser scenario requires Playwright, private temporary credentials and an isolated E2E database.");
}
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const credentials = JSON.parse(await readFile(credentialsPath, "utf8"));
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ locale: "fr-CA", viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(20_000);
const browserErrors = [];
page.on("pageerror", (error) => browserErrors.push(error.message));
const runSuffix = randomUUID().slice(0, 6);
const clientLastName = `Validation-${runSuffix}`;
const importedLastName = `History-${runSuffix}`;
const report = { startedAt: new Date().toISOString(), database: credentials.database, checks: {}, artifacts: {} };
await mkdir(artifactDirectory, { recursive: true });

async function browserRequest(path, method = "GET", body, withCsrf = true) {
  return page.evaluate(async ({ backendUrl, path, method, body, withCsrf }) => {
    const token = document.cookie.split("; ").find((cookie) => cookie.startsWith("XSRF-TOKEN="));
    const response = await fetch(`${backendUrl}${path}`, {
      method, credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest",
        ...(withCsrf && token ? { "X-XSRF-TOKEN": decodeURIComponent(token.slice("XSRF-TOKEN=".length)) } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { backendUrl, path, method, body, withCsrf });
}

async function addVehicle(make, model, plate) {
  await page.getByRole("button", { name: "Ajouter un véhicule", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ajouter un véhicule", exact: true });
  await dialog.getByLabel("Marque", { exact: false }).fill(make);
  await dialog.getByLabel("Modèle", { exact: false }).fill(model);
  await dialog.getByLabel("Année", { exact: false }).fill("2020");
  await dialog.getByLabel("Plaque d'immatriculation", { exact: false }).fill(plate);
  await dialog.getByRole("button", { name: "Enregistrer le véhicule", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
}

try {
  const health = await context.request.get(`${backendUrl}/api/health`);
  assert.equal(health.status(), 200);
  assert.equal(health.headers()["x-vicartech-isolated-database"], credentials.database);
  report.checks.isolatedDatabaseConfirmed = true;
  await page.goto(`${frontendUrl}/clients`);
  await page.getByRole("button", { name: "Se connecter", exact: true }).waitFor();
  assert.equal((await browserRequest("/api/v1/clients")).status, 401);
  assert.equal((await browserRequest("/login", "POST", { email: credentials.email, password: credentials.password }, false)).status, 419);
  report.checks.guestRejected = true;
  report.checks.csrfEnforced = true;

  await page.getByLabel("Courriel", { exact: false }).fill(credentials.email);
  await page.getByLabel("Mot de passe", { exact: false }).fill(credentials.password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.getByRole("button", { name: "Ajouter un client", exact: true }).waitFor();
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name === "vicartech-e2e-session");
  assert.ok(sessionCookie?.httpOnly);
  assert.equal(sessionCookie.sameSite, "Lax");
  report.checks.cookieLogin = true;
  report.checks.httpOnlySession = true;

  await page.getByRole("button", { name: "Ajouter un client", exact: true }).click();
  await page.getByLabel("Prénom", { exact: false }).fill("Browser");
  await page.getByRole("textbox", { name: "Nom", exact: true }).fill(clientLastName);
  await page.getByLabel("Numéro civique", { exact: false }).fill("125");
  await page.getByLabel("Rue", { exact: false }).fill("Principale");
  await page.getByRole("combobox", { name: "Ville", exact: true }).fill("Shawinigan");
  await page.getByRole("combobox", { name: "Pays", exact: true }).fill("Canada");
  await page.getByRole("option", { name: "Canada", exact: true }).click();
  await page.getByLabel("Code postal", { exact: false }).fill("G9N1A1");
  await page.getByRole("button", { name: "Vérifier et confirmer", exact: true }).click();
  await page.getByRole("button", { name: "Confirmer l’adresse", exact: true }).click();
  await addVehicle("Toyota", "Corolla", `BROWSER1-${runSuffix}`);
  await addVehicle("Honda", "Civic", `BROWSER2-${runSuffix}`);
  const creationResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/clients") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Enregistrer le client", exact: true }).click();
  const creation = await creationResponse;
  assert.equal(creation.status(), 201);
  const client = (await creation.json()).data;
  assert.equal(client.vehicles.length, 2);
  assert.equal(client.address.city, "Shawinigan");
  await page.getByText(`Browser ${clientLastName}`, { exact: true }).waitFor();
  report.checks.clientWithTwoVehiclesCreated = true;

  await page.reload();
  await page.getByText(`Browser ${clientLastName}`, { exact: true }).waitFor();
  report.checks.browserReloadPersisted = true;
  await page.locator(".MuiCard-root").filter({ hasText: `Browser ${clientLastName}` }).getByRole("button", { name: "Modifier le client", exact: true }).click();
  await page.getByLabel("Prénom", { exact: false }).fill("BrowserUpdated");
  await page.getByRole("button", { name: "Enregistrer le client", exact: true }).click();
  await page.getByText(`BrowserUpdated ${clientLastName}`, { exact: true }).waitFor();
  await page.goto(`${frontendUrl}/vehicles`);
  const vehicleCard = page.locator(".MuiCard-root").filter({ hasText: `BROWSER1-${runSuffix}` });
  await vehicleCard.getByRole("button", { name: "Modifier le véhicule", exact: true }).click();
  await page.getByLabel("Modèle", { exact: false }).fill("Corolla Cross");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await vehicleCard.getByText("Toyota Corolla Cross", { exact: true }).waitFor();
  report.checks.clientAndVehicleEdited = true;
  execFileSync("php", ["tests/browser-fixture.php", "verify"], {
    cwd: backendDirectory,
    input: JSON.stringify({ clientId: client.id, firstName: "BrowserUpdated", vehicleModel: "Corolla Cross" }),
    stdio: ["pipe", "pipe", "pipe"],
  });
  report.checks.directMariaDbPersistence = true;
  const desktopScreenshot = `${artifactDirectory}/vehicles-desktop.png`;
  await page.screenshot({ path: desktopScreenshot, fullPage: true });
  report.artifacts.desktop = desktopScreenshot;
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const mobileScreenshot = `${artifactDirectory}/vehicles-mobile.png`;
  await page.screenshot({ path: mobileScreenshot, fullPage: true });
  report.artifacts.mobile = mobileScreenshot;
  report.checks.phoneViewport = true;
  await page.setViewportSize({ width: 1280, height: 900 });

  const localClientId = randomUUID();
  const localVehicleId = randomUUID();
  const localClients = JSON.stringify([{ id: localClientId, firstName: "Imported", lastName: importedLastName, phone: "", email: "", createdAt: "2024-01-02T03:04:05.123Z", previousNotes: "preserved" }]);
  const localVehicles = JSON.stringify([{ id: localVehicleId, clientId: localClientId, make: "Subaru", model: "Impreza", year: 2020, vin: "", licensePlate: "IMPORT1", createdAt: "2024-01-02T03:04:05.123Z" }]);
  const localAppointments = JSON.stringify([{ id: randomUUID(), clientId: localClientId, vehicleId: localVehicleId }]);
  await page.evaluate(({ localClients, localVehicles, localAppointments }) => {
    localStorage.setItem("garagetech.clients", localClients);
    localStorage.setItem("garagetech.vehicles", localVehicles);
    localStorage.setItem("garagetech.appointments", localAppointments);
  }, { localClients, localVehicles, localAppointments });
  const firstDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Importer les clients et véhicules de ce navigateur", exact: true }).click();
  const backupDownload = await firstDownload;
  const backupPath = `${artifactDirectory}/${backupDownload.suggestedFilename()}`;
  await backupDownload.saveAs(backupPath);
  await page.getByText(/Clients créés : 1 ; déjà présents : 0/).waitFor();
  const repeatedDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Importer les clients et véhicules de ce navigateur", exact: true }).click();
  await (await repeatedDownload).saveAs(`${artifactDirectory}/repeated-import-backup.json`);
  await page.getByText(/Clients créés : 0 ; déjà présents : 1/).waitFor();
  const preservedOriginals = await page.evaluate(() => ({ clients: localStorage.getItem("garagetech.clients"), vehicles: localStorage.getItem("garagetech.vehicles"), appointments: localStorage.getItem("garagetech.appointments") }));
  assert.deepEqual(preservedOriginals, { clients: localClients, vehicles: localVehicles, appointments: localAppointments });
  const backupContent = JSON.parse(await readFile(backupPath, "utf8"));
  assert.equal(backupContent.clients[0].previousNotes, "preserved");
  report.checks.backupDownloaded = true;
  report.checks.importRepeatedWithoutDuplicates = true;
  report.checks.originalLocalDataPreserved = true;

  await page.goto(`${frontendUrl}/clients`);
  const importedCard = page.locator(".MuiCard-root").filter({ hasText: `Imported ${importedLastName}` });
  await importedCard.getByRole("button", { name: "Supprimer le client", exact: true }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await page.getByText(/Cette fiche est utilisée par un rendez-vous/).waitFor();
  assert.equal((await browserRequest(`/api/v1/clients/${localClientId}`)).status, 200);
  report.checks.localHistoryProtected = true;
  // Close the still-open confirmation before signing out.
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
  await page.getByRole("button", { name: "Se connecter", exact: true }).waitFor();
  assert.equal((await browserRequest("/api/v1/clients")).status, 401);
  assert.equal((await browserRequest("/api/v1/vehicles")).status, 401);
  assert.equal((await browserRequest("/api/user")).status, 401);
  report.checks.logoutAndProtectedRoutes = true;
  assert.deepEqual(browserErrors, []);
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.failure = error.message;
  await page.screenshot({ path: `${artifactDirectory}/failure.png`, fullPage: true }).catch(() => undefined);
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(`${artifactDirectory}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
  console.log(JSON.stringify({ status: report.status, checks: report.checks, report: `${artifactDirectory}/report.json` }));
}
