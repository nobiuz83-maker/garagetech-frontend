import { appointmentStartInstant } from './appointment.time';
import { normalizeAddress, validateAddress } from '../addresses/address.utils';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getServiceById } from '../catalog/catalog.storage';
import { getSettings, SETTINGS_KEY, timeMinutes, validateAppointmentSchedule } from '../settings/settings.storage';
import { appointmentStatuses, type Appointment, type AppointmentInput } from '../service/service.types';
import { getAppointmentSchedule, isAppointmentApiEnabled } from './appointment.snapshot';

export const schedulingPolicy = { preventOverlaps: true };

export function validateAppointmentInput(input: AppointmentInput, records: Appointment[], identifier?: string): AppointmentInput {
  validateAddress(input.addressDetails);
  if (!getClients().some((client) => client.id === input.clientId)) throw new Error('clientRequired');
  if (!getVehicles().some((vehicle) => vehicle.id === input.vehicleId && vehicle.clientId === input.clientId)) throw new Error('vehicleRequired');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date)) || new Date(input.date).toISOString().slice(0, 10) !== input.date) throw new Error('dateRequired');
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(input.startTime) || !timePattern.test(input.endTime) || input.endTime <= input.startTime) throw new Error('timeInvalid');
  if (!appointmentStartInstant(input.date, input.startTime) || !appointmentStartInstant(input.date, input.endTime)) throw new Error('timeInvalid');
  if (!input.description.trim()) throw new Error('descriptionRequired');
  if (!appointmentStatuses.includes(input.status)) throw new Error('statusInvalid');
  const existing = records.find((appointment) => appointment.id === identifier);
  if (identifier && !existing) throw new Error('missing');
  const service = input.serviceId ? getServiceById(input.serviceId) : undefined;
  if (input.serviceId) {
    const preservesUnavailableService = isAppointmentApiEnabled && existing?.serviceId === input.serviceId && existing.serviceType === input.serviceType;
    if ((!service && !preservesUnavailableService) || (service && !service.active && existing?.serviceId !== service.id)) throw new Error('serviceRequired');
  } else if (!existing || existing.serviceId || !input.serviceType.trim() || existing.serviceType !== input.serviceType) {
    throw new Error('serviceRequired');
  }
  const settings = getSettings();
  const timeChanged = !existing || existing.date !== input.date || existing.startTime !== input.startTime || existing.endTime !== input.endTime;
  const hasSchedule = isAppointmentApiEnabled ? getAppointmentSchedule() !== null : localStorage.getItem(SETTINGS_KEY) !== null;
  if (hasSchedule && timeChanged && input.status !== 'cancelled') validateAppointmentSchedule(input, settings);
  const gap = isAppointmentApiEnabled ? getAppointmentSchedule()?.intervalMinutes ?? 0 : settings.appointments.intervalMinutes;
  const preventOverlaps = isAppointmentApiEnabled ? getAppointmentSchedule()?.preventOverlaps ?? true : schedulingPolicy.preventOverlaps && settings.appointments.preventOverlaps;
  if (preventOverlaps && input.status !== 'cancelled' && records.some((appointment) => appointment.id !== identifier
    && appointment.status !== 'cancelled' && appointment.date === input.date
    && timeMinutes(appointment.startTime) < timeMinutes(input.endTime) + gap
    && timeMinutes(input.startTime) < timeMinutes(appointment.endTime) + gap)) throw new Error('conflict');
  return { ...input, serviceType: service ? service.nameFr || service.nameEn : input.serviceType,
    ...(input.addressDetails ? { addressDetails: normalizeAddress(input.addressDetails) } : {}) };
}
