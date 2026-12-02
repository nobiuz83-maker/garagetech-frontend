import { getClientVehicleSnapshot } from "../../app/api/clientVehicleSnapshot";
import { assertClientHasNoLocalReferences, assertVehicleHasNoLocalReferences, readLocalDataReferences } from "../../app/api/localDataReferences";
import { readLocalClientVehicleBackup, saveAndDownloadLocalBackup } from "../../app/api/localClientVehicleBackup";
import { clientDocumentSchema, vehicleDocumentSchema } from "../../app/api/hybridData";
import { z } from "zod";
import { addressSchema } from "../addresses/address.utils";
import type { Client, ClientInput } from "./client.types";
import type { VehicleInput } from "../vehicles/vehicle.types";
import { ApiError, requestApi } from "../../app/api/httpClient";
import { replaceClientVehicleSnapshot } from "../../app/api/clientVehicleSnapshot";
import { companyHeaders, companyWriteHeaders } from "../../app/api/companyHeaders";

const vehicleSchema = z.object({
  data: vehicleDocumentSchema.optional(),
  id: z.string().uuid(),
  clientId: z.string().uuid(),
  make: z.string(),
  model: z.string(),
  year: z.number().int(),
  vin: z.string(),
  licensePlate: z.string(),
  createdAt: z.string().datetime(),
});

const clientSchema = z.object({
  data: clientDocumentSchema.optional(),
  id: z.string().uuid(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string(),
  email: z.string(),
  address: addressSchema.optional(),
  createdAt: z.string().datetime(),
});

const clientCollectionSchema = z.object({
  data: z.array(clientSchema.extend({ vehicles: z.array(vehicleSchema) })),
  meta: z.object({
    current_page: z.number().int().positive(),
    last_page: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  }).optional(),
});

type ApiClient = z.infer<typeof clientCollectionSchema>["data"][number];

export interface ClientVehicleDraft extends VehicleInput {
  id: string;
  isNew: boolean;
}

export async function refreshClientVehicleSnapshot(): Promise<void> {
  const clients: ApiClient[] = [];
  let page = 1;
  let lastPage = 1;
  let expectedTotal: number | undefined;

  do {
    const path = page === 1 ? "/api/v1/clients" : `/api/v1/clients?page=${page}`;
    const parsed = clientCollectionSchema.safeParse(await requestApi(path, 'GET', undefined, 'protected', companyHeaders()));
    if (!parsed.success) throw new ApiError(200, "api:invalidResponse");
    const { data: pageClients, meta } = parsed.data;
    if (meta) {
      if (meta.current_page !== page || (expectedTotal !== undefined && (meta.total !== expectedTotal || meta.last_page !== lastPage))) {
        throw new ApiError(200, "api:invalidResponse");
      }
      expectedTotal = meta.total;
      lastPage = meta.last_page;
    } else if (page > 1) {
      throw new ApiError(200, "api:invalidResponse");
    }
    clients.push(...pageClients);
    page += 1;
  } while (page <= lastPage);

  const vehicles = clients.flatMap((client) => client.vehicles);
  const hasInvalidRelationship = clients.some((client) =>
    client.vehicles.some((vehicle) => vehicle.clientId !== client.id),
  );
  const hasDuplicateIdentifiers = new Set(clients.map((client) => client.id)).size !== clients.length
    || new Set(vehicles.map((vehicle) => vehicle.id)).size !== vehicles.length;
  if (hasInvalidRelationship || hasDuplicateIdentifiers || (expectedTotal !== undefined && clients.length !== expectedTotal)) {
    throw new ApiError(200, "api:invalidResponse");
  }

  // Publish only a complete, validated collection; a failed page leaves the previous snapshot usable.
  replaceClientVehicleSnapshot({
    clients: clients.map((client) => clientSchema.parse(client)),
    vehicles,
  });
}

export async function saveApiClient(clientId: string | undefined, input: ClientInput, vehicles: ClientVehicleDraft[]): Promise<Client> {
  if (clientId) {
    const retainedIds = new Set(vehicles.filter((vehicle) => !vehicle.isNew).map((vehicle) => vehicle.id));
    for (const vehicle of getClientVehicleSnapshot().vehicles) {
      if (vehicle.clientId === clientId && !retainedIds.has(vehicle.id)) assertVehicleHasNoLocalReferences(vehicle.id);
    }
  }
  const response = await requestApi(clientId ? `/api/v1/clients/${clientId}` : "/api/v1/clients", clientId ? "PUT" : "POST", {
    ...input,
    data: writableDocument(input.data),
    vehicles: vehicles.map(({ isNew, id, ...vehicle }) => ({ ...vehicle, data: writableDocument(vehicle.data), ...(!isNew ? { id } : {}) })),
  }, 'protected', companyWriteHeaders());
  const parsed = z.object({ data: clientSchema }).safeParse(response);
  if (!parsed.success) throw new ApiError(200, "api:invalidResponse");
  await refreshClientVehicleSnapshot();
  return parsed.data.data;
}

export async function archiveApiClient(clientId: string): Promise<void> {
  assertClientHasNoLocalReferences(clientId, getClientVehicleSnapshot().vehicles.filter((vehicle) => vehicle.clientId === clientId).map((vehicle) => vehicle.id));
  await requestApi(`/api/v1/clients/${clientId}`, "DELETE", undefined, 'protected', companyWriteHeaders());
  await refreshClientVehicleSnapshot();
}

export async function saveApiVehicle(vehicleId: string | undefined, clientId: string, input: VehicleInput): Promise<void> {
  await requestApi(vehicleId ? `/api/v1/vehicles/${vehicleId}` : "/api/v1/vehicles", vehicleId ? "PUT" : "POST", { ...input, data: writableDocument(input.data), clientId }, 'protected', companyWriteHeaders());
  await refreshClientVehicleSnapshot();
}

export async function archiveApiVehicle(vehicleId: string): Promise<void> {
  const { vehicles } = getClientVehicleSnapshot();
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === vehicleId);
  if (selectedVehicle && vehicles.filter((vehicle) => vehicle.clientId === selectedVehicle.clientId).length <= 1) {
    throw new Error("LAST_VEHICLE_REQUIRED");
  }
  assertVehicleHasNoLocalReferences(vehicleId);
  await requestApi(`/api/v1/vehicles/${vehicleId}`, "DELETE", undefined, 'protected', companyWriteHeaders());
  await refreshClientVehicleSnapshot();
}

export interface ClientVehicleImportReport {
  createdClients: number;
  createdVehicles: number;
  skippedClients: number;
  skippedVehicles: number;
  referencesChecked: number;
  backupFileName: string;
}

export async function importLocalClientsAndVehicles(): Promise<ClientVehicleImportReport> {
  const backup = readLocalClientVehicleBackup();
  const localClients = backup.clients;
  const localVehicles = backup.vehicles;
  const parsed = z.object({
    clients: z.array(clientSchema.passthrough()),
    vehicles: z.array(vehicleSchema.passthrough()),
  }).safeParse({ clients: localClients, vehicles: localVehicles });
  if (!parsed.success) throw new ApiError(0, "api:invalidLocalData");
  const clientIds = new Set(parsed.data.clients.map((client) => client.id));
  const vehicleIds = new Set(parsed.data.vehicles.map((vehicle) => vehicle.id));
  if (clientIds.size !== parsed.data.clients.length || vehicleIds.size !== parsed.data.vehicles.length
    || parsed.data.vehicles.some((vehicle) => !clientIds.has(vehicle.clientId))) {
    throw new ApiError(0, "api:invalidLocalData");
  }
  const references = readLocalDataReferences();
  const vehicleOwners = new Map(parsed.data.vehicles.map((vehicle) => [vehicle.id, vehicle.clientId]));
  // Mileage can reference a destination customer independently of the vehicle owner.
  if (references.some((reference) => (reference.clientId && !clientIds.has(reference.clientId))
    || (reference.vehicleId && !vehicleIds.has(reference.vehicleId))
    || (reference.module !== "accounting" && reference.clientId && reference.vehicleId && vehicleOwners.get(reference.vehicleId) !== reference.clientId))) {
    throw new ApiError(0, "api:unresolvedReferences");
  }
  const backupFileName = saveAndDownloadLocalBackup(backup);
  // Send the originals: controlled import archives unknown properties without stripping them.
  const response = await requestApi("/api/v1/clients/import", "POST", { clients: localClients, vehicles: localVehicles }, 'protected', companyWriteHeaders());
  const reportSchema = z.object({ data: z.object({
    createdClients: z.number().int().nonnegative(),
    createdVehicles: z.number().int().nonnegative(),
    skippedClients: z.number().int().nonnegative(),
    skippedVehicles: z.number().int().nonnegative(),
  }) });
  const report = reportSchema.safeParse(response);
  if (!report.success) throw new ApiError(200, "api:invalidResponse");
  await refreshClientVehicleSnapshot();
  return { ...report.data.data, referencesChecked: references.length, backupFileName };
}

function writableDocument<Document extends { schemaVersion: 1; legacyProperties?: unknown }>(document: Document | undefined) {
  if (!document) return undefined;
  const editableProperties = { ...document };
  delete editableProperties.legacyProperties;
  return editableProperties;
}
