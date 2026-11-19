import { assertClientHasNoLocalReferences } from "../../app/api/localDataReferences";
import { getClientVehicleSnapshot, isClientApiEnabled } from "../../app/api/clientVehicleSnapshot";
import { normalizeAddress, validateAddress } from "../addresses/address.utils";
import type { Client, ClientInput } from "./client.types";
import type { VehicleInput } from "../vehicles/vehicle.types";

import {
  addVehicle,
  deleteVehiclesByClient,
  getVehiclesByClient,
} from "../vehicles/vehicle.storage";

const STORAGE_KEY = "garagetech.clients";

export function getClients(): Client[] {
  if (isClientApiEnabled) return getClientVehicleSnapshot().clients;
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? (JSON.parse(data) as Client[]) : [];
  } catch {
    return [];
  }
}

function saveClients(clients: Client[]): void {
  if (isClientApiEnabled) throw new Error("Use the asynchronous API repository to save clients.");
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
}

export function addClient(
  input: ClientInput,
  vehicleInput: VehicleInput
): Client {
  validateAddress(input.address);
  const client: Client = {
    ...input,
    ...(input.address ? { address: normalizeAddress(input.address) } : {}),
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
  validateAddress(input.address);
  const normalized = input.address ? { ...input, address: normalizeAddress(input.address) } : input;
  const clients = getClients().map((client) =>
    client.id === id ? { ...client, ...normalized } : client
  );

  saveClients(clients);
}

export function deleteClient(id: string): void {
  assertClientHasNoLocalReferences(id, getVehiclesByClient(id).map((vehicle) => vehicle.id));
  const remainingClients = getClients().filter(
    (client) => client.id !== id
  );

  saveClients(remainingClients);
  deleteVehiclesByClient(id);
}

export function getClientVehicleCount(id: string): number {
  return getVehiclesByClient(id).length;
}
