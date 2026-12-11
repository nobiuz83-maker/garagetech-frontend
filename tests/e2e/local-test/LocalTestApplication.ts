import { expect, type Page } from "@playwright/test";

export class LocalTestApplication {
  public constructor(private readonly page: Page) {}

  public async openRoute(routePath: string): Promise<void> {
    const documentResponse = await this.page.goto(routePath, { waitUntil: "load" });

    expect(documentResponse?.status(), `${routePath} should serve the LOCAL-TEST React app`).toBe(200);
    await expect(this.page.locator("#root > *").first()).toBeVisible();
  }

  public async signInAsLocalTestAdministrator(password: string): Promise<void> {
    await this.page.getByLabel(/Courriel|Email/).fill("admin@vicartech-test.example");
    await this.page.getByLabel(/Mot de passe|Password/).fill(password);
    await this.page.getByRole("button", { name: /Se connecter|Sign in/ }).click();
  }
}
