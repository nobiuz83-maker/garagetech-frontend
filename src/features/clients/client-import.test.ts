// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStorage } from "../../test/storage";
import { importLocalClientsAndVehicles } from "./client.repository";
import { requestApi } from "../../app/api/httpClient";
import { setCompanySelection } from "../companies/companySelection";

vi.mock("../../app/api/httpClient", () => ({
  requestApi: vi.fn(),
  ApiError: class extends Error {
    constructor(_status: number, message: string) { super(message); }
  },
}));

beforeEach(() => {
  vi.stubGlobal("localStorage", createTestStorage());
  setCompanySelection("synthetic-user", "b0f13a88-8631-4ef2-a7b4-e48c97719104");
  vi.resetAllMocks();
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:backup"), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

afterEach(() => { setCompanySelection(null, null); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Controlled local client import", () => {
  it("backs up original properties and sends them without removing the original collection", async () => {
    const clients = [{ id: "b0f13a88-8631-4ef2-a7b4-e48c97719101", firstName: "Marie", lastName: "Roy", phone: "", email: "", createdAt: "2024-01-02T03:04:05Z", previousSettings: { enabled: true } }];
    const originalClients = JSON.stringify(clients);
    localStorage.setItem("garagetech.clients", originalClients);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: { createdClients: 1, createdVehicles: 0, skippedClients: 0, skippedVehicles: 0 } }).mockResolvedValueOnce({ data: [] });
    await importLocalClientsAndVehicles();
    expect(requestApi).toHaveBeenNthCalledWith(1, "/api/v1/clients/import", "POST", { clients, vehicles: [] }, "protected", expect.objectContaining({ "X-Company-ID": expect.any(String), "Idempotency-Key": expect.any(String) }));
    expect(localStorage.getItem("garagetech.clients")).toBe(originalClients);
    const backupKey = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).find((storageKey) => storageKey?.startsWith("garagetech.clientVehicleBackup."));
    if (!backupKey) throw new Error("Expected a dated client and vehicle backup.");
    expect(JSON.parse(localStorage.getItem(backupKey) ?? "null")).toEqual(expect.objectContaining({ clients, vehicles: [] }));
  });

  it("does not contact the server when the backup cannot be saved", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("Storage quota exceeded"); });
    await expect(importLocalClientsAndVehicles()).rejects.toThrow("api:backupFailed");
    expect(requestApi).not.toHaveBeenCalled();
  });

  it("preserves mileage whose destination customer differs from the vehicle owner", async () => {
    const ownerId = "b0f13a88-8631-4ef2-a7b4-e48c97719101";
    const customerId = "b0f13a88-8631-4ef2-a7b4-e48c97719102";
    const vehicleId = "b0f13a88-8631-4ef2-a7b4-e48c97719103";
    const client = { firstName: "Marie", lastName: "Roy", phone: "", email: "", createdAt: "2024-01-02T03:04:05Z" };
    localStorage.setItem("garagetech.clients", JSON.stringify([{ ...client, id: ownerId }, { ...client, id: customerId }]));
    localStorage.setItem("garagetech.vehicles", JSON.stringify([{ id: vehicleId, clientId: ownerId, make: "Toyota", model: "Corolla", year: 2020, vin: "", licensePlate: "", createdAt: client.createdAt }]));
    const accounting = JSON.stringify({ trips: [{ id: "trip", clientId: customerId, vehicleId }] });
    localStorage.setItem("garagetech.accounting.v1", accounting);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: { createdClients: 2, createdVehicles: 1, skippedClients: 0, skippedVehicles: 0 } }).mockResolvedValueOnce({ data: [] });
    const report = await importLocalClientsAndVehicles();
    expect(report.referencesChecked).toBe(1);
    expect(localStorage.getItem("garagetech.accounting.v1")).toBe(accounting);
  });

  it("rejects a local module reference that would be orphaned by import", async () => {
    localStorage.setItem("garagetech.appointments", JSON.stringify([{ id: "appointment", clientId: "missing-client", vehicleId: "missing-vehicle" }]));
    const originalHistory = localStorage.getItem("garagetech.appointments");
    await expect(importLocalClientsAndVehicles()).rejects.toThrow("api:unresolvedReferences");
    expect(requestApi).not.toHaveBeenCalled();
    expect(localStorage.getItem("garagetech.appointments")).toBe(originalHistory);
  });

  it("rejects malformed local JSON before contacting the server", async () => {
    localStorage.setItem("garagetech.clients", "invalid JSON");
    await expect(importLocalClientsAndVehicles()).rejects.toThrow("api:invalidLocalData");
    expect(requestApi).not.toHaveBeenCalled();
  });
});
