import type { Client } from "../../features/clients/client.types";
import type { Vehicle } from "../../features/vehicles/vehicle.types";

export const isClientApiEnabled = import.meta.env.VITE_CLIENT_DATA_SOURCE === "api";

export interface ClientVehicleSnapshot {
  clients: Client[];
  vehicles: Vehicle[];
}

let snapshot: ClientVehicleSnapshot = { clients: [], vehicles: [] };

export function getClientVehicleSnapshot(): ClientVehicleSnapshot {
  return snapshot;
}

export function replaceClientVehicleSnapshot(nextSnapshot: ClientVehicleSnapshot): void {
  snapshot = nextSnapshot;
}
