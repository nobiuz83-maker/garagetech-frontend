import type { Client, ClientInput } from "./client.types";
import type { VehicleInput } from "../vehicles/vehicle.types";

import {
  addVehicle,
  deleteVehiclesByClient,
  getVehiclesByClient,
} from "../vehicles/vehicle.storage";

const STORAGE_KEY = "garagetech.clients";

export function getClients(): Client[] {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? (JSON.parse(data) as Client[]) : [];
  } catch {
    return [];
  }
}

function saveClients(clients: Client[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
}

export function addClient(
  input: ClientInput,
  vehicleInput: VehicleInput
): Client {
  const client: Client = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };

  addVehicle(client.id, vehicleInput);

  try {
    saveClients([...getClients(), client]);
  } catch (error) {
    deleteVehiclesByClient(client.id);
    throw error;
  }

  return client;
}

export function updateClient(
  id: string,
  input: ClientInput
): void {
  const clients = getClients().map((client) =>
    client.id === id ? { ...client, ...input } : client
  );

  saveClients(clients);
}

export function deleteClient(id: string): void {
  const remainingClients = getClients().filter(
    (client) => client.id !== id
  );

  saveClients(remainingClients);
  deleteVehiclesByClient(id);
}

export function getClientVehicleCount(id: string): number {
  return getVehiclesByClient(id).length;
}
