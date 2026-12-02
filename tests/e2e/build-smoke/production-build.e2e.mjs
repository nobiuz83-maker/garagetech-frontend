import { expect, test } from "@playwright/test";

test("executes the production React build and serves refreshed SPA routes", async ({ page }) => {
  const javascriptErrors = [];
  const failedFrontendAssets = [];
  const loadedFrontendAssets = [];

  page.on("pageerror", (error) => {
    javascriptErrors.push(error.message);
  });
  page.on("response", (response) => {
    const responseUrl = new URL(response.url());
    if (!responseUrl.pathname.startsWith("/assets/")) {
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
    if (requestUrl.pathname.startsWith("/assets/")) {
      failedFrontendAssets.push(`Failed ${requestUrl.pathname}`);
    }
  });

  for (const routePath of ["/", "/clients", "/appointments"]) {
    const documentResponse = await page.goto(routePath, { waitUntil: "load" });

    expect(documentResponse?.status(), `${routePath} should return the built application`).toBe(200);
    await expect(page.locator("#root > *").first()).toBeVisible();
    await page.reload({ waitUntil: "load" });
    await expect(page.locator("#root > *").first()).toBeVisible();
  }

  expect(loadedFrontendAssets.some((assetPath) => assetPath.endsWith(".js"))).toBe(true);
  expect(failedFrontendAssets).toEqual([]);
  expect(javascriptErrors).toEqual([]);
});
