import { assertAppointmentHasNoLocalReferences } from '../../app/api/localDataReferences';
import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import type { Appointment, AppointmentInput } from '../service/service.types';
import type { GarageSettings } from '../settings/settings.types';
import { getInterventions } from '../service/service.storage';
import { getAppointmentSnapshot, replaceAppointmentSnapshot } from './appointment.snapshot';
import { appointmentSchema, appointmentScheduleSchema } from './appointment.schema';
import { validateAppointmentInput } from './appointment.validation';
import { companyHeaders, companyWriteHeaders } from '../../app/api/companyHeaders';

const apiAppointmentSchema = appointmentSchema.safeExtend({ version: z.number().int().positive() });
const collectionSchema = z.object({ data: z.array(apiAppointmentSchema), meta: z.object({
  current_page: z.number().int().positive(), last_page: z.number().int().positive(), total: z.number().int().nonnegative(),
}) });
const scheduleResponseSchema = z.object({ data: z.object({ schemaVersion: z.literal(1), schedule: appointmentScheduleSchema }).nullable() });

export async function refreshAppointmentSnapshot(): Promise<void> {
  const records: Appointment[] = [];
  let page = 1;
  let lastPage = 1;
  let expectedTotal: number | undefined;
  do {
    const response = collectionSchema.safeParse(await requestApi(`/api/v1/appointments?page=${page}`, 'GET', undefined, 'protected', companyHeaders()));
    if (!response.success) throw new ApiError(200, 'api:invalidResponse');
    const { data, meta } = response.data;
    if (meta.current_page !== page || (expectedTotal !== undefined && (meta.total !== expectedTotal || meta.last_page !== lastPage))) throw new ApiError(200, 'api:invalidResponse');
    expectedTotal = meta.total;
    lastPage = meta.last_page;
    records.push(...data);
    page += 1;
  } while (page <= lastPage);
  if (records.length !== expectedTotal || new Set(records.map((appointment) => appointment.id)).size !== records.length) throw new ApiError(200, 'api:invalidResponse');
  const schedule = scheduleResponseSchema.safeParse(await requestApi('/api/v1/appointment-schedule', 'GET', undefined, 'protected', companyHeaders()));
  if (!schedule.success) throw new ApiError(200, 'api:invalidResponse');
  replaceAppointmentSnapshot(records, schedule.data.data?.schedule ?? null);
}

export async function saveApiAppointment(input: AppointmentInput, identifier?: string): Promise<void> {
  const normalized = validateAppointmentInput(input, getAppointmentSnapshot(), identifier);
  const existing = getAppointmentSnapshot().find((appointment) => appointment.id === identifier);
  const { clientId, vehicleId, date, startTime, endTime, status, serviceType, serviceId, description, notes, address, addressDetails } = normalized;
  await requestApi(identifier ? `/api/v1/appointments/${identifier}` : '/api/v1/appointments', identifier ? 'PUT' : 'POST', {
    clientId, vehicleId, date, startTime, endTime, status, serviceType, serviceId: serviceId ?? null,
    description, notes, address, addressDetails: addressDetails ?? null, ...(normalized.notificationDetails ? { notificationDetails: normalized.notificationDetails } : {}), ...(existing ? { version: existing.version } : {}),
  }, 'protected', companyWriteHeaders());
  await refreshAppointmentSnapshot();
}

export async function cancelApiAppointment(identifier: string): Promise<void> {
  await requestApi(`/api/v1/appointments/${identifier}/cancel`, 'POST', { version: appointmentVersion(identifier) }, 'protected', companyWriteHeaders());
  await refreshAppointmentSnapshot();
}

export async function archiveApiAppointment(identifier: string): Promise<void> {
  if (getInterventions().some((intervention) => intervention.appointmentId === identifier)) throw new Error('linked');
  assertAppointmentHasNoLocalReferences(identifier);
  await requestApi(`/api/v1/appointments/${identifier}`, 'DELETE', { version: appointmentVersion(identifier) }, 'protected', companyWriteHeaders());
  await refreshAppointmentSnapshot();
}

function appointmentVersion(identifier: string): number {
  const appointment = getAppointmentSnapshot().find((record) => record.id === identifier);
  if (!appointment?.version) throw new ApiError(0, 'api:invalidResponse');
  return appointment.version;
}

export async function saveApiAppointmentSchedule(schedule: GarageSettings['appointments']): Promise<void> {
  const response = await requestApi('/api/v1/appointment-schedule', 'PUT', { schemaVersion: 1, schedule }, 'protected', companyWriteHeaders());
  const parsed = scheduleResponseSchema.safeParse(response);
  if (!parsed.success) throw new ApiError(200, 'api:invalidResponse');
  replaceAppointmentSnapshot(getAppointmentSnapshot(), parsed.data.data?.schedule ?? null);
}

export interface AppointmentImportReport {
  createdAppointments: number;
  skippedAppointments: number;
  backupFileName: string;
}

export function readLocalAppointments(): unknown[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('garagetech.appointments') ?? '[]');
    return z.array(z.unknown()).parse(value);
  } catch {
    throw new ApiError(0, 'api:invalidLocalData');
  }
}

export function exportLocalAppointments(): string {
  const appointments = readLocalAppointments();
  return saveAppointmentBackup(appointments);
}

function saveAppointmentBackup(appointments: unknown[]): string {
  const exportedAt = new Date().toISOString();
  const content = JSON.stringify({ schemaVersion: 1, timeZone: 'America/Toronto', exportedAt, appointments }, null, 2);
  const filename = `vicartech-appointments-${exportedAt.replace(/[:.]/g, '-')}.json`;
  try {
    localStorage.setItem(`garagetech.appointmentBackup.${exportedAt}`, content);
    const downloadUrl = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const downloadLink = document.createElement('a');
    downloadLink.href = downloadUrl;
    downloadLink.download = filename;
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    return filename;
  } catch {
    throw new ApiError(0, 'api:backupFailed');
  }
}

export async function importLocalAppointments(): Promise<AppointmentImportReport> {
  const originals = readLocalAppointments();
  const records = z.array(appointmentSchema).safeParse(originals);
  if (!records.success || new Set(records.data.map((appointment) => appointment.id)).size !== records.data.length) throw new ApiError(0, 'api:invalidLocalData');
  const clientIds = new Set(getClients().map((client) => client.id));
  const vehicles = new Map(getVehicles().map((vehicle) => [vehicle.id, vehicle.clientId]));
  if (records.data.some((appointment) => !clientIds.has(appointment.clientId) || vehicles.get(appointment.vehicleId) !== appointment.clientId)) throw new ApiError(0, 'api:unresolvedReferences');
  const backupFileName = saveAppointmentBackup(originals);
  const response = await requestApi('/api/v1/appointments/import', 'POST', { appointments: originals }, 'protected', companyWriteHeaders());
  const report = z.object({ data: z.object({ createdAppointments: z.number().int().nonnegative(), skippedAppointments: z.number().int().nonnegative() }) }).safeParse(response);
  if (!report.success) throw new ApiError(200, 'api:invalidResponse');
  await refreshAppointmentSnapshot();
  return { ...report.data.data, backupFileName };
}
