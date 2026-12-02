// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import ClientApiBoundary from "./ClientApiBoundary";
import ClientApiToolbar from "./ClientApiToolbar";

vi.mock("./clientVehicleSnapshot", async (importOriginal) => ({
  ...await importOriginal<typeof import("./clientVehicleSnapshot")>(),
  isClientApiEnabled: true,
}));

vi.mock("../../features/appointments/appointment.snapshot", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../features/appointments/appointment.snapshot")>(),
  isAppointmentApiEnabled: true,
}));

beforeEach(async () => {
  await i18n.changeLanguage("fr-CA");
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderApplication() {
  return render(<ClientApiBoundary><ClientApiToolbar /><div>Protected clients</div></ClientApiBoundary>);
}

async function submitLogin() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/Courriel/), "owner@example.test");
  await user.type(screen.getByLabelText(/Mot de passe/), "test password");
  await user.click(screen.getByRole("button", { name: "Se connecter" }));
}

function mockAuthenticatedRequests() {
  vi.mocked(fetch).mockImplementation(async (input) => {
    const path = String(input);
    if (path.includes("/api/v1/appointments")) return new Response(JSON.stringify({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } }));
    if (path.includes("/api/v1/appointment-schedule")) return new Response(JSON.stringify({ data: null }));
    if (path.endsWith("/api/user")) return new Response(JSON.stringify({ id: 1 }));
    if (path.includes("/api/v1/clients")) return new Response(JSON.stringify({ data: [] }));
    return new Response(null, { status: 204 });
  });
}

describe("Authentication interface", () => {
  it("shows the first visit login without an error", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 401 }));
    renderApplication();
    await screen.findByRole("button", { name: "Se connecter" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows incorrect credentials when Laravel rejects the password with 422", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ errors: { email: ["INVALID_CREDENTIALS"] } }), { status: 422 }));
    renderApplication();
    await screen.findByRole("button", { name: "Se connecter" });
    await submitLogin();
    expect(await screen.findByText(i18n.t("validation:serverField"))).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens the protected interface after a successful login", async () => {
    mockAuthenticatedRequests();
    vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 401 }));
    renderApplication();
    await screen.findByRole("button", { name: "Se connecter" });
    await submitLogin();
    await screen.findByText("Protected clients");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps an authenticated interface open and reports CSRF failures accurately", async () => {
    mockAuthenticatedRequests();
    renderApplication();
    await screen.findByText("Protected clients");
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 419 }));
    await userEvent.setup().click(screen.getByRole("button", { name: "Actualiser les données" }));
    expect((await screen.findByRole("alert")).textContent).toBe(i18n.t("api:csrfFailed"));
    expect(screen.getByText("Protected clients")).toBeTruthy();
  });

  it("shows an expired session after authenticated data access is refused", async () => {
    mockAuthenticatedRequests();
    renderApplication();
    await screen.findByText("Protected clients");
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 401 }));
    await userEvent.setup().click(screen.getByRole("button", { name: "Actualiser les données" }));
    await screen.findByRole("button", { name: "Se connecter" });
    expect(screen.getByRole("alert").textContent).toBe(i18n.t("api:sessionExpired"));
    expect(screen.queryByText("Protected clients")).toBeNull();
  });

  it("signs out voluntarily without an error", async () => {
    mockAuthenticatedRequests();
    renderApplication();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Se déconnecter" }));
    await screen.findByRole("button", { name: "Se connecter" });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Protected clients")).toBeNull();
  });

  it("restores a confirmed session on remount", async () => {
    mockAuthenticatedRequests();
    const firstView = renderApplication();
    await screen.findByText("Protected clients");
    firstView.unmount();
    renderApplication();
    await screen.findByText("Protected clients");
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("keeps logout available when an authenticated dependency fails during startup", async () => {
    mockAuthenticatedRequests();
    const authenticatedFetch = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (...argumentsList) => {
      if (String(argumentsList[0]).includes('/api/v1/appointments')) return new Response('{}', { status: 503 });
      if (!authenticatedFetch) throw new Error('The authenticated request fixture is unavailable.');
      return authenticatedFetch(...argumentsList);
    });
    renderApplication();
    await screen.findByRole('button', { name: 'Se déconnecter' });
    expect(screen.queryByText('Protected clients')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(i18n.t('api:unavailable'));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Se déconnecter' }));
    await screen.findByRole('button', { name: 'Se connecter' });
  });

  it("allows logout after login succeeds but initial business data cannot load", async () => {
    mockAuthenticatedRequests();
    const authenticatedFetch = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (...argumentsList) => {
      if (String(argumentsList[0]).includes('/api/v1/clients')) return new Response('{}', { status: 503 });
      if (!authenticatedFetch) throw new Error('The authenticated request fixture is unavailable.');
      return authenticatedFetch(...argumentsList);
    }).mockResolvedValueOnce(new Response('{}', { status: 401 }));
    renderApplication();
    await screen.findByRole('button', { name: 'Se connecter' });
    await submitLogin();
    await screen.findByRole('button', { name: 'Se déconnecter' });
    expect(screen.queryByRole('button', { name: 'Se connecter' })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Se déconnecter' }));
    await screen.findByRole('button', { name: 'Se connecter' });
  });

});
