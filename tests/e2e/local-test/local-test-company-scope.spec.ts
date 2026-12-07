import { expect, test } from "@playwright/test";
import { z } from "zod";
import { LocalTestApplication } from "./LocalTestApplication";

const createdCompanyResponseSchema = z.object({
  data: z.object({ id: z.uuid(), displayName: z.string() }),
});

test("signs in without a company, creates one, and scopes client requests to its returned ID", async ({ page }) => {
  const administratorPassword = process.env.LOCAL_TEST_ADMIN_PASSWORD;
  expect(administratorPassword, "Set LOCAL_TEST_ADMIN_PASSWORD in the test shell.").toBeTruthy();

  const application = new LocalTestApplication(page);
  await application.openRoute("/");
  await application.signInAsLocalTestAdministrator(administratorPassword ?? "");

  await expect(page.getByRole("heading", { name: /Tableau de bord|Dashboard/ })).toBeVisible();
  await expect(page.getByText(/Aucune entreprise|no companies/i)).toHaveCount(0);

  await page.getByRole("link", { name: /Entreprises|Companies/ }).click();
  await expect(page.getByText(/Aucune entreprise n'est associée|There are no companies linked/)).toBeVisible();

  const companyCreationResponsePromise = page.waitForResponse((response) => {
    const responseUrl = new URL(response.url());
    return response.request().method() === "POST" && responseUrl.pathname === "/api/v1/companies";
  });
  await page.getByLabel(/Nom de l'entreprise|Company name/).fill("LOCAL-TEST synthetic garage");
  await page.getByRole("button", { name: /Créer une entreprise|Create company/ }).click();

  const companyCreationResponse = await companyCreationResponsePromise;
  expect(companyCreationResponse.status()).toBe(201);
  const createdCompanyResponse = createdCompanyResponseSchema.safeParse(await companyCreationResponse.json());
  expect(createdCompanyResponse.success).toBe(true);
  if (!createdCompanyResponse.success) {
    throw new Error("CompanyService returned an invalid company creation response.");
  }
  expect(createdCompanyResponse.data.data.displayName).toBe("LOCAL-TEST synthetic garage");
  const createdCompanyId = createdCompanyResponse.data.data.id;

  const clientsRequestPromise = page.waitForRequest((request) => {
    const requestUrl = new URL(request.url());
    return request.method() === "GET" && requestUrl.pathname === "/api/v1/clients";
  });
  await page.goto("/clients");
  const clientsRequest = await clientsRequestPromise;

  expect(clientsRequest.headers()["x-company-id"]).toBe(createdCompanyId);
  expect((await clientsRequest.response())?.status()).toBe(200);
  await expect(page.getByRole("button", { name: /Ajouter un client|Add client/ })).toBeVisible();
});
