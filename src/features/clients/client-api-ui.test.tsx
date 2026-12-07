// @vitest-environment jsdom
import "../../app/i18n";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import ClientApiBoundary from "../../app/api/ClientApiBoundary";
import { replaceClientVehicleSnapshot } from "../../app/api/clientVehicleSnapshot";
import { ApiError, requestApi, verifySession, subscribeToSessionExpiration, loadCurrentUser } from "../../app/api/httpClient";
import { createTestStorage } from "../../test/storage";
import ClientsPage from "./ClientsPage";
import { setCompanySelection } from "../companies/companySelection";

const companyContextMocks = vi.hoisted(() => ({
  loadAccessibleCompanies: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("@mui/icons-material", () => ({ Add: () => null, Delete: () => null, DirectionsCar: () => null, Edit: () => null }));
vi.mock("../../app/api/clientVehicleSnapshot", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../app/api/clientVehicleSnapshot")>(),
  isClientApiEnabled: true,
}));
vi.mock("../../app/api/httpClient", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../app/api/httpClient")>(),
  requestApi: vi.fn(),
  verifySession: vi.fn(),
  loadCurrentUser: vi.fn(),
  subscribeToSessionExpiration: vi.fn(),
}));

vi.mock("../appointments/appointment.repository", () => ({ refreshAppointmentSnapshot: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../companies/useCompanyContext", () => ({
  useCompanyContext: () => ({
    activeCompany: { id: "eabbb423-cfb5-4b79-a186-9fa4c60a1cb1" },
    loadAccessibleCompanies: companyContextMocks.loadAccessibleCompanies,
    clear: companyContextMocks.clear,
  }),
}));

const clientId = "b0f13a88-8631-4ef2-a7b4-e48c97719101";
const vehicleId = "b0f13a88-8631-4ef2-a7b4-e48c97719102";
const createdAt = "2024-01-02T03:04:05Z";
const submittedClientSchema = z.object({
  firstName: z.string(), lastName: z.string(), phone: z.string(), email: z.string(),
  vehicles: z.array(z.object({ make: z.string(), model: z.string(), year: z.number(), vin: z.string(), licensePlate: z.string() })),
});

let expireSession: (() => void) | undefined;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(verifySession).mockResolvedValue(undefined);
  vi.mocked(loadCurrentUser).mockResolvedValue({ id: "17", name: "Example User", email: "owner@example.test" });
  companyContextMocks.loadAccessibleCompanies.mockResolvedValue(undefined);
  vi.mocked(subscribeToSessionExpiration).mockImplementation((listener) => { expireSession = listener; return vi.fn(); });
  vi.stubGlobal("localStorage", createTestStorage());
  setCompanySelection("17", "eabbb423-cfb5-4b79-a186-9fa4c60a1cb1");
  replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
});
afterEach(() => { cleanup(); setCompanySelection(null, null); vi.unstubAllGlobals(); });

describe("Client forms connected to the API", () => {
  it("shows all client field errors and focuses the first invalid field", async () => {
    vi.mocked(requestApi).mockResolvedValue({ data: [] });
    const user = userEvent.setup();
    render(<ClientApiBoundary><ClientsPage /></ClientApiBoundary>);
    await user.click(await screen.findByRole("button", { name: "Ajouter un client" }));
    const firstNameField = await screen.findByLabelText(/Prénom/);
    await user.click(screen.getByRole("button", { name: "Enregistrer le client" }));
    expect(firstNameField.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText(/^Nom/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByText("Ce champ est obligatoire.")).toHaveLength(2);
    expect(firstNameField).toBe(document.activeElement);
    expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes("véhicule"))).toBe(true);
    await user.type(firstNameField, "Marie");
    expect(firstNameField.getAttribute("aria-invalid")).toBe("false");
  });

  it("submits the client and first vehicle together and reloads persisted records", async () => {
    let records: unknown[] = [];
    vi.mocked(requestApi).mockImplementation(async (path, method, body) => {
      if (path === "/api/v1/clients" && method === "POST") {
        const input = submittedClientSchema.parse(body);
        const record = {
          ...input, id: clientId, createdAt,
          vehicles: input.vehicles.map((vehicle) => ({ ...vehicle, id: vehicleId, clientId, createdAt })),
        };
        records = [record];
        return { data: record };
      }
      if (path === "/api/v1/clients") return { data: records, meta: { current_page: 1, last_page: 1, total: records.length } };
      throw new Error(`Unexpected API request: ${path}`);
    });
    localStorage.setItem("garagetech.clients", "original local backup");
    const user = userEvent.setup();
    const firstView = render(<ClientApiBoundary><ClientsPage /></ClientApiBoundary>);
    await user.click(await screen.findByRole("button", { name: "Ajouter un client" }));
    await user.type(await screen.findByLabelText(/Prénom/), "Marie");
    await user.type(screen.getByLabelText(/^Nom/), "Roy");
    await user.click(screen.getByRole("button", { name: "Ajouter un véhicule" }));
    await user.type(await screen.findByLabelText(/Marque/), "Toyota");
    await user.type(screen.getByLabelText(/Modèle/), "Corolla");
    await user.click(screen.getByRole("button", { name: "Enregistrer le véhicule" }));
    await user.click(await screen.findByRole("button", { name: "Enregistrer le client" }));
    expect(await screen.findByText("Marie Roy")).toBeTruthy();
    expect(requestApi).toHaveBeenCalledWith("/api/v1/clients", "POST", expect.objectContaining({
      firstName: "Marie", vehicles: [expect.objectContaining({ make: "Toyota", model: "Corolla" })],
    }), "protected", expect.objectContaining({
      "X-Company-ID": "eabbb423-cfb5-4b79-a186-9fa4c60a1cb1",
      "Idempotency-Key": expect.any(String),
    }));
    expect(localStorage.getItem("garagetech.clients")).toBe("original local backup");
    firstView.unmount();
    render(<ClientApiBoundary><ClientsPage /></ClientApiBoundary>);
    expect(await screen.findByText("Marie Roy")).toBeTruthy();
  });

  it("returns to sign-in and clears server data when a form request reports an expired session", async () => {
    vi.mocked(requestApi).mockResolvedValue({ data: [] });
    render(<ClientApiBoundary><ClientsPage /></ClientApiBoundary>);
    await screen.findByRole("button", { name: "Ajouter un client" });
    act(() => expireSession?.());
    expect(await screen.findByRole("button", { name: "Se connecter" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ajouter un client" })).toBeNull();
  });

  it("shows an unavailable server without falling back to or overwriting browser data", async () => {
    localStorage.setItem("garagetech.clients", "original local backup");
    vi.mocked(requestApi).mockRejectedValue(new ApiError(0, "api:unavailable"));
    render(<ClientApiBoundary><ClientsPage /></ClientApiBoundary>);
    expect(await screen.findByText(/Le serveur est inaccessible/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ajouter un client" })).toBeNull();
    expect(localStorage.getItem("garagetech.clients")).toBe("original local backup");
  });
});
