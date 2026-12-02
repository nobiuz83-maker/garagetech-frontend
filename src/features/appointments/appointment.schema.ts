import { z } from 'zod';
import { addressSchema } from '../addresses/address.utils';
import { appointmentStatuses } from '../service/service.types';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const appointmentSchema = z.object({
  id: z.string().uuid(), clientId: z.string().uuid(), vehicleId: z.string().uuid(),
  date: z.iso.date(), startTime: timeSchema, endTime: timeSchema,
  status: z.enum(appointmentStatuses), serviceId: z.string().optional(), serviceType: z.string().min(1),
  description: z.string().min(1), notes: z.string(), address: z.string(), addressDetails: addressSchema.optional(),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), version: z.number().int().positive().optional(),
  data: z.object({ schemaVersion: z.literal(1), legacyProperties: z.record(z.string(), z.unknown()).optional(), notificationDetails: z.unknown().optional(), cancellationOrigin: z.enum(['client', 'garage']).optional() }).strict().optional(),
}).refine((appointment) => appointment.endTime > appointment.startTime, { path: ['endTime'] });

export const appointmentScheduleSchema = z.object({
  workDays: z.array(z.number().int().min(0).max(6)).max(7),
  openingTime: timeSchema, closingTime: timeSchema, defaultDurationMinutes: z.number().int().min(1).max(1439),
  intervalMinutes: z.number().int().min(0).max(1439), breakStart: z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d)?$/),
  breakEnd: z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d)?$/), preventOverlaps: z.boolean(), bookingLeadMinutes: z.number().int().nonnegative().optional(),
}).strict();
