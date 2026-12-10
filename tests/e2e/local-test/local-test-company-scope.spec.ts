import { expect } from "@playwright/test";
import { test } from "./firefox-fixtures";
import { z } from "zod";
import { LocalTestApplication } from "./LocalTestApplication";

const companyCollectionSchema = z.object({
  data: z.array(z.object({ id: z.uuid(), displayName: z.string(), status: z.enum(["active", "archived"]) })),
});

test("signs in with the existing LOCAL-TEST company and scopes client requests to its ID", async ({ page }) => {
  const testAccountPassword = process.env.LOCAL_TEST_E2E_PASSWORD;
  expect(testAccountPassword, "Enter the dedicated LOCAL-TEST test-account password when prompted.").toBeTruthy();

  const application = new LocalTestApplication(page);
  await application.openRoute("/clients");
  const companiesResponsePromise = page.waitForResponse((response) => {
    const responseUrl = new URL(response.url());
    return response.request().method() === "GET" && responseUrl.pathname === "/api/v1/companies";
  });
  const clientsRequestPromise = page.waitForRequest((request) => {
    const requestUrl = new URL(request.url());
    return request.method() === "GET" && requestUrl.pathname === "/api/v1/clients";
  });
  await application.signInAsLocalTestAdministrator(testAccountPassword ?? "");

  const companiesResponse = await companiesResponsePromise;
  expect(companiesResponse.status()).toBe(200);
  const parsedCompanies = companyCollectionSchema.safeParse(await companiesResponse.json());
  expect(parsedCompanies.success).toBe(true);
  if (!parsedCompanies.success) {
    throw new Error("CompanyService returned an invalid accessible company collection.");
  }
  const activeCompany = parsedCompanies.data.data.find((company) => company.status === "active");
  if (!activeCompany) {
    throw new Error("The LOCAL-TEST account needs an active company before client requests can be tested.");
  }

  const clientsRequest = await clientsRequestPromise;
  expect(clientsRequest.headers()["x-company-id"]).toBe(activeCompany.id);
  expect((await clientsRequest.response())?.status()).toBe(200);
  await expect(page.getByRole("button", { name: /Ajouter un client|Add client/ })).toBeVisible();
});

test("creates, updates, and reloads a supplier through the server API", async ({ page }) => {
  const testAccountPassword = process.env.LOCAL_TEST_E2E_PASSWORD;
  expect(testAccountPassword, "Enter the dedicated LOCAL-TEST test-account password when prompted.").toBeTruthy();

  const application = new LocalTestApplication(page);
  await application.openRoute("/suppliers");
  await application.signInAsLocalTestAdministrator(testAccountPassword ?? "");
  const supplierListResponse = await page.waitForResponse((response) => {
    const responseUrl = new URL(response.url());
    return response.request().method() === "GET" && responseUrl.pathname === "/api/v1/inventory/suppliers";
  });
  expect(supplierListResponse.status()).toBe(200);

  const uniqueSupplierName = `E2E-LOCAL-${crypto.randomUUID()}`;
  await page.getByRole("button", { name: /Ajouter un fournisseur|Add supplier/ }).click();
  const supplierDialog = page.getByRole("dialog");
  await supplierDialog.getByLabel(/Nom commercial|Trade name/).fill(uniqueSupplierName);

  const createResponsePromise = page.waitForResponse((response) => {
    const responseUrl = new URL(response.url());
    return response.request().method() === "POST" && responseUrl.pathname === "/api/v1/inventory/suppliers";
  });
  await supplierDialog.getByRole("button", { name: /Enregistrer|Save/ }).click();
  expect((await createResponsePromise).status()).toBe(201);
  await expect(page.getByText(uniqueSupplierName)).toBeVisible();

  const supplierRow = page.getByRole("row").filter({ hasText: uniqueSupplierName });
  await supplierRow.getByRole("button", { name: /Modifier|Edit/ }).click();
  const updatedSupplierName = `${uniqueSupplierName}-updated`;
  const editDialog = page.getByRole("dialog");
  await editDialog.getByLabel(/Nom commercial|Trade name/).fill(updatedSupplierName);

  const updateResponsePromise = page.waitForResponse((response) => {
    const responseUrl = new URL(response.url());
    return response.request().method() === "PUT" && /^\/api\/v1\/inventory\/suppliers\/[0-9a-f-]+$/i.test(responseUrl.pathname);
  });
  await editDialog.getByRole("button", { name: /Enregistrer|Save/ }).click();
  expect((await updateResponsePromise).status()).toBe(200);
  await expect(page.getByText(updatedSupplierName)).toBeVisible();

  await page.reload({ waitUntil: "load" });
  await expect(page.getByText(updatedSupplierName)).toBeVisible();
});
