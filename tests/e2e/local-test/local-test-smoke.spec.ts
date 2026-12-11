import { expect } from "@playwright/test";
import { test } from "./firefox-fixtures";
import { LocalTestApplication } from "./LocalTestApplication";

test("serves the React app, its assets, SPA routes, and secure CSRF bootstrap", async ({ page }) => {
  const javascriptErrors: string[] = [];
  const failedFrontendAssets: string[] = [];
  const loadedFrontendAssets: string[] = [];

  page.on("pageerror", (error) => {
    javascriptErrors.push(error.message);
  });
  page.on("response", (response) => {
    const responseUrl = new URL(response.url());
    if (!responseUrl.pathname.startsWith("/assets/") && !responseUrl.pathname.startsWith("/build/assets/")) {
      return;
    }

    if (response.status() >= 400) {
      failedFrontendAssets.push(`${response.status()} ${responseUrl.pathname}`);
      return;
    }

    loadedFrontendAssets.push(responseUrl.pathname);
  });
  page.on("requestfailed", (request) => {
    const requestUrl = new URL(request.url());
    if (requestUrl.pathname.startsWith("/assets/") || requestUrl.pathname.startsWith("/build/assets/")) {
      failedFrontendAssets.push(`Failed ${requestUrl.pathname}`);
    }
  });

  const application = new LocalTestApplication(page);
  for (const routePath of ["/", "/clients", "/appointments"]) {
    await application.openRoute(routePath);
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#root > *").first()).toBeVisible();
  }

  const csrfResponse = await page.request.get("/sanctum/csrf-cookie");
  expect(csrfResponse.status()).toBe(204);
  expect(csrfResponse.headers()["set-cookie"]).toMatch(/XSRF-TOKEN=.*;.*Secure/i);
  expect(loadedFrontendAssets.some((assetPath) => assetPath.endsWith(".js"))).toBe(true);
  expect(failedFrontendAssets).toEqual([]);
  expect(javascriptErrors).toEqual([]);
});
