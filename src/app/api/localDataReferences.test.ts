// @vitest-environment jsdom
import { addClient, deleteClient, getClients } from "../../features/clients/client.storage";
import { getVehiclesByClient } from "../../features/vehicles/vehicle.storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStorage } from "../../test/storage";
import { assertClientHasNoLocalReferences, assertVehicleHasNoLocalReferences, readLocalDataReferences } from "./localDataReferences";

beforeEach(() => {
  vi.stubGlobal("localStorage", createTestStorage());
  let generatedIdentifier = 0;
  vi.stubGlobal("crypto", { randomUUID: () => `reference-${++generatedIdentifier}` });
});
afterEach(() => vi.unstubAllGlobals());

describe("Historical local references", () => {
  it("protects client and vehicle references from appointments, interventions and commercial documents", () => {
    localStorage.setItem("garagetech.appointments", JSON.stringify([{ id: "appointment", clientId: "client", vehicleId: "vehicle" }]));
    localStorage.setItem("garagetech.commercial.v1", JSON.stringify({ documents: [{ id: "invoice", clientId: "other-client", vehicleId: "other-vehicle" }] }));
    expect(readLocalDataReferences()).toHaveLength(2);
    expect(() => assertClientHasNoLocalReferences("client", [])).toThrow("LOCAL_HISTORY_REFERENCED");
    expect(() => assertVehicleHasNoLocalReferences("other-vehicle")).toThrow("LOCAL_HISTORY_REFERENCED");
    expect(() => assertClientHasNoLocalReferences("unreferenced-client", [])).not.toThrow();
    expect(localStorage.getItem("garagetech.commercial.v1")).toContain("invoice");
  });

  it("protects mileage and odometer references while accepting older accounting records without those optional collections", () => {
    localStorage.setItem("garagetech.accounting.v1", JSON.stringify({ version: 1 }));
    expect(readLocalDataReferences()).toEqual([]);
    localStorage.setItem("garagetech.accounting.v1", JSON.stringify({ trips: [{ id: "trip", vehicleId: "vehicle", clientId: "client" }], odometers: [{ id: "odometer", vehicleId: "vehicle" }] }));
    expect(readLocalDataReferences()).toHaveLength(2);
    expect(() => assertVehicleHasNoLocalReferences("vehicle")).toThrow("LOCAL_HISTORY_REFERENCED");
  });

  it("keeps both original collections when a referenced client cannot be deleted", () => {
    const client = addClient({ firstName: "Marie", lastName: "Roy", phone: "", email: "" }, { make: "Toyota", model: "Corolla", year: 2020, vin: "", licensePlate: "" });
    const [vehicle] = getVehiclesByClient(client.id);
    localStorage.setItem("garagetech.appointments", JSON.stringify([{ id: "appointment", clientId: client.id, vehicleId: vehicle.id }]));
    const originalClients = localStorage.getItem("garagetech.clients");
    const originalVehicles = localStorage.getItem("garagetech.vehicles");
    expect(() => deleteClient(client.id)).toThrow("LOCAL_HISTORY_REFERENCED");
    expect(getClients()).toHaveLength(1);
    expect(localStorage.getItem("garagetech.clients")).toBe(originalClients);
    expect(localStorage.getItem("garagetech.vehicles")).toBe(originalVehicles);
  });

  it("refuses removal when stored history cannot be inspected", () => {
    localStorage.setItem("garagetech.interventions", "invalid JSON");
    expect(() => assertVehicleHasNoLocalReferences("vehicle")).toThrow("LOCAL_REFERENCES_INVALID");
    expect(localStorage.getItem("garagetech.interventions")).toBe("invalid JSON");
  });
});
