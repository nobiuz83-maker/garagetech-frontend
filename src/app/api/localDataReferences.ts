import { z } from "zod";

const referenceSchema = z.object({
  id: z.string(),
  clientId: z.string().optional(),
  vehicleId: z.string().optional(),
  appointmentId: z.string().optional(),
}).passthrough();

export interface LocalDataReference {
  module: string;
  recordId: string;
  clientId?: string;
  vehicleId?: string;
  appointmentId?: string;
}

const referenceCollections = [
  { key: "garagetech.appointments", module: "appointments" },
  { key: "garagetech.interventions", module: "interventions" },
  { key: "garagetech.inventory.v1", module: "inventory", property: "interventions" },
  { key: "garagetech.commercial.v1", module: "commercial", property: "documents" },
  { key: "garagetech.accounting.v1", module: "accounting", property: "trips", optional: true },
  { key: "garagetech.accounting.v1", module: "accounting", property: "odometers", optional: true },
] as const;

export function readLocalDataReferences(): LocalDataReference[] {
  const references: LocalDataReference[] = [];
  for (const collection of referenceCollections) {
    const originalValue = localStorage.getItem(collection.key);
    if (originalValue === null) continue;
    try {
      const storedValue: unknown = JSON.parse(originalValue);
      const records = "property" in collection
        ? z.record(z.string(), z.unknown()).parse(storedValue)[collection.property]
        : storedValue;
      if (records === undefined && "optional" in collection && collection.optional) continue;
      const parsedRecords = z.array(referenceSchema).parse(records);
      for (const record of parsedRecords) {
        references.push({ module: collection.module, recordId: record.id, clientId: record.clientId, vehicleId: record.vehicleId, ...(record.appointmentId ? { appointmentId: record.appointmentId } : {}) });
      }
    } catch {
      throw new Error("LOCAL_REFERENCES_INVALID");
    }
  }
  return references;
}

export function assertClientHasNoLocalReferences(clientId: string, vehicleIds: string[]): void {
  const linkedVehicleIds = new Set(vehicleIds);
  if (readLocalDataReferences().some((reference) => reference.clientId === clientId || (reference.vehicleId && linkedVehicleIds.has(reference.vehicleId)))) {
    throw new Error("LOCAL_HISTORY_REFERENCED");
  }
}

export function assertVehicleHasNoLocalReferences(vehicleId: string): void {
  if (readLocalDataReferences().some((reference) => reference.vehicleId === vehicleId)) {
    throw new Error("LOCAL_HISTORY_REFERENCED");
  }
}

export function assertAppointmentHasNoLocalReferences(appointmentId: string): void {
  if (readLocalDataReferences().some((reference) => reference.appointmentId === appointmentId)) {
    throw new Error("LOCAL_HISTORY_REFERENCED");
  }
}
