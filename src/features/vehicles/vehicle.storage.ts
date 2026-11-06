import type { Vehicle, VehicleInput } from "./vehicle.types";

const STORAGE_KEY = "garagetech.vehicles";

export function getVehicles(): Vehicle[] {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? (JSON.parse(data) as Vehicle[]) : [];
}

function saveVehicles(vehicles: Vehicle[]): void {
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
  const vehicle = vehicles.find((v) => v.id === id);

  if (!vehicle) return;

  const count = vehicles.filter(
    (v) => v.clientId === vehicle.clientId
  ).length;

  if (count <= 1) {
    throw new Error(
      "Impossible de supprimer le dernier véhicule du client."
    );
  }

  saveVehicles(vehicles.filter((v) => v.id !== id));
}

export function deleteVehiclesByClient(clientId: string): void {
  saveVehicles(
    getVehicles().filter((v) => v.clientId !== clientId)
  );
}
