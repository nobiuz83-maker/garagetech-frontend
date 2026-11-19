import { assertVehicleHasNoLocalReferences } from "../../app/api/localDataReferences";
import { getClientVehicleSnapshot, isClientApiEnabled } from "../../app/api/clientVehicleSnapshot";
import type { Vehicle, VehicleInput } from "./vehicle.types";

const STORAGE_KEY = "garagetech.vehicles";

export function getVehicles(): Vehicle[] {
  if (isClientApiEnabled) return getClientVehicleSnapshot().vehicles;
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? (JSON.parse(data) as Vehicle[]) : [];
}

function saveVehicles(vehicles: Vehicle[]): void {
  if (isClientApiEnabled) throw new Error("Use the asynchronous API repository to save vehicles.");
  localStorage.setItem(STORAGE_KEY, JSON.stringify(vehicles));
}

export function getVehiclesByClient(clientId: string): Vehicle[] {
  return getVehicles().filter(
    (vehicle) => vehicle.clientId === clientId
  );
}

export function addVehicle(
  clientId: string,
  input: VehicleInput
): Vehicle {
  const vehicle: Vehicle = {
    ...input,
    id: crypto.randomUUID(),
    clientId,
    createdAt: new Date().toISOString(),
  };

  saveVehicles([...getVehicles(), vehicle]);

  return vehicle;
}

export function updateVehicle(
  id: string,
  input: VehicleInput
): void {
  const vehicles = getVehicles().map((vehicle) =>
    vehicle.id === id
      ? { ...vehicle, ...input }
      : vehicle
  );

  saveVehicles(vehicles);
}

export function deleteVehicle(id: string): void {
  const vehicles = getVehicles();
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === id);

  if (!selectedVehicle) return;

  const clientVehicleCount = vehicles.filter(
    (vehicle) => vehicle.clientId === selectedVehicle.clientId
  ).length;

  if (clientVehicleCount <= 1) {
    throw new Error(
      "LAST_VEHICLE_REQUIRED"
    );
  }

  assertVehicleHasNoLocalReferences(id);
  saveVehicles(vehicles.filter((vehicle) => vehicle.id !== id));
}

export function deleteVehiclesByClient(clientId: string): void {
  for (const vehicle of getVehiclesByClient(clientId)) assertVehicleHasNoLocalReferences(vehicle.id);
  saveVehicles(
    getVehicles().filter((vehicle) => vehicle.clientId !== clientId)
  );
}
