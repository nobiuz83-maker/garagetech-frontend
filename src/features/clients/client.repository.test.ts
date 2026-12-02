// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, requestApi } from "../../app/api/httpClient";
import { getClientVehicleSnapshot, replaceClientVehicleSnapshot } from "../../app/api/clientVehicleSnapshot";
import { refreshClientVehicleSnapshot, saveApiClient, saveApiVehicle } from "./client.repository";

vi.mock("../../app/api/httpClient", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../app/api/httpClient")>(),
  requestApi: vi.fn(),
}));
vi.mock("../../app/api/companyHeaders", () => ({
  companyHeaders: () => ({ "X-Company-ID": "b0f13a88-8631-4ef2-a7b4-e48c97719101" }),
  companyWriteHeaders: () => ({ "X-Company-ID": "b0f13a88-8631-4ef2-a7b4-e48c97719101", "Idempotency-Key": "test-operation" }),
}));

const firstClient = {
  id: "b0f13a88-8631-4ef2-a7b4-e48c97719101",
  firstName: "Marie", lastName: "Roy", phone: "", email: "",
  createdAt: "2024-01-02T03:04:05Z", vehicles: [],
};
const secondClient = { ...firstClient, id: "b0f13a88-8631-4ef2-a7b4-e48c97719102", firstName: "Ada" };

beforeEach(() => {
  vi.resetAllMocks();
  replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
});

describe("API client and vehicle snapshot", () => {
  it("loads every page before exposing the complete collection", async () => {
    vi.mocked(requestApi)
      .mockResolvedValueOnce({ data: [firstClient], meta: { current_page: 1, last_page: 2, total: 2 } })
      .mockResolvedValueOnce({ data: [secondClient], meta: { current_page: 2, last_page: 2, total: 2 } });
    await refreshClientVehicleSnapshot();
    expect(requestApi).toHaveBeenNthCalledWith(2, "/api/v1/clients?page=2", "GET", undefined, "protected", { "X-Company-ID": expect.any(String) });
    expect(getClientVehicleSnapshot().clients.map((client) => client.id)).toEqual([firstClient.id, secondClient.id]);
  });

  it("preserves the previous snapshot when a later page fails", async () => {
    const previousSnapshot = { clients: [firstClient], vehicles: [] };
    replaceClientVehicleSnapshot(previousSnapshot);
    vi.mocked(requestApi)
      .mockResolvedValueOnce({ data: [secondClient], meta: { current_page: 1, last_page: 2, total: 2 } })
      .mockRejectedValueOnce(new ApiError(503, "api:unavailable"));
    await expect(refreshClientVehicleSnapshot()).rejects.toBeInstanceOf(ApiError);
    expect(getClientVehicleSnapshot()).toBe(previousSnapshot);
  });

  it("rejects duplicate records and mismatched vehicle relationships", async () => {
    vi.mocked(requestApi).mockResolvedValueOnce({ data: [firstClient, firstClient] });
    await expect(refreshClientVehicleSnapshot()).rejects.toBeInstanceOf(ApiError);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: [{ ...firstClient, vehicles: [{
      id: "b0f13a88-8631-4ef2-a7b4-e48c97719103", clientId: secondClient.id,
      make: "Toyota", model: "Corolla", year: 2020, vin: "", licensePlate: "", createdAt: firstClient.createdAt,
    }] }] });
    await expect(refreshClientVehicleSnapshot()).rejects.toBeInstanceOf(ApiError);
    expect(getClientVehicleSnapshot()).toEqual({ clients: [], vehicles: [] });
  });

  it("omits the historical archive from ordinary writes while retaining editable document properties", async () => {
    vi.mocked(requestApi).mockResolvedValueOnce({ data: firstClient }).mockResolvedValue({ data: [] });
    await saveApiClient(firstClient.id, {
      firstName: firstClient.firstName, lastName: firstClient.lastName, phone: "", email: "",
      data: { schemaVersion: 1, preferences: { language: "fr" }, legacyProperties: { archived: true } },
    }, []);
    expect(requestApi).toHaveBeenNthCalledWith(1, `/api/v1/clients/${firstClient.id}`, "PUT", expect.objectContaining({
      data: { schemaVersion: 1, preferences: { language: "fr" } },
    }), "protected", expect.objectContaining({ "X-Company-ID": expect.any(String), "Idempotency-Key": expect.any(String) }));
    await saveApiVehicle(undefined, firstClient.id, {
      make: "Toyota", model: "Corolla", year: 2020, vin: "", licensePlate: "",
      data: { schemaVersion: 1, engine: { engineCode: "ABC" }, legacyProperties: { archived: true } },
    });
    expect(requestApi).toHaveBeenCalledWith("/api/v1/vehicles", "POST", expect.objectContaining({
      data: { schemaVersion: 1, engine: { engineCode: "ABC" } },
    }), "protected", expect.objectContaining({ "X-Company-ID": expect.any(String), "Idempotency-Key": expect.any(String) }));
  });
});
