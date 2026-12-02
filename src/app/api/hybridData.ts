import { z } from "zod";

export const clientDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  preferences: z.object({
    language: z.enum(["fr", "en"]).optional(),
    preferredContactMethod: z.enum(["sms", "email", "phone"]).optional(),
    appointmentNotifications: z.enum(["none", "email", "sms", "both"]).optional(),
  }).optional(),
  additionalInformation: z.object({ notes: z.string().nullable().optional() }).optional(),
  legacyProperties: z.record(z.string(), z.json()).optional(),
});

export const vehicleDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  engine: z.object({ displacement: z.number().optional(), fuelType: z.string().nullable().optional(), engineCode: z.string().nullable().optional() }).optional(),
  transmission: z.object({ type: z.string().nullable().optional(), gears: z.number().int().optional() }).optional(),
  tires: z.object({ front: z.string().nullable().optional(), rear: z.string().nullable().optional() }).optional(),
  locksmith: z.object({ keyType: z.string().nullable().optional(), immobilizerGeneration: z.string().nullable().optional(), remoteFrequencyMHz: z.number().optional() }).optional(),
  legacyProperties: z.record(z.string(), z.json()).optional(),
});

export type ClientDocument = z.infer<typeof clientDocumentSchema>;
export type VehicleTechnicalData = z.infer<typeof vehicleDocumentSchema>;
