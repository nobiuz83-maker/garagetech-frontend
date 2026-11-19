import { getAppointmentSnapshot, isAppointmentApiEnabled } from '../appointments/appointment.snapshot';
import { validateAppointmentInput } from '../appointments/appointment.validation';
export { schedulingPolicy } from '../appointments/appointment.validation';
import { mergedInterventions } from '../inventory/inventory.storage';
import { saveInventoryIntervention } from '../inventory/inventory.service';
import { normalizeAddress, validateAddress } from '../addresses/address.utils';
import { appliedPricingSchema } from '../settings/settings.storage';
import { dollarLineCents, hourlyCents, hoursCents, sumCents } from '../settings/money';
import { getServiceById } from '../catalog/catalog.storage';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { interventionStatuses } from './service.types';
import type { Appointment, AppointmentInput, Intervention, InterventionInput } from './service.types';
const serviceStorageKeys = { appointments: 'garagetech.appointments', interventions: 'garagetech.interventions' };
function readRecords<T>(key: string): T[] {
  const storedValue = localStorage.getItem(key);
  if (!storedValue) return [];
  const data: unknown = JSON.parse(storedValue);
  if (!Array.isArray(data)) throw new Error('storage');
  return data as T[];
}
export const getAppointments = () => isAppointmentApiEnabled ? getAppointmentSnapshot() : readRecords<Appointment>(serviceStorageKeys.appointments);
export const getInterventions = () => mergedInterventions();
function validateClientVehicleAssociation(clientId: string, vehicleId: string) {
  if (!getClients().some(client => client.id === clientId)) throw new Error('clientRequired');
  if (!getVehicles().some(vehicle => vehicle.id === vehicleId && vehicle.clientId === clientId)) throw new Error('vehicleRequired');
}
function isValidDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}
export function saveAppointment(input: AppointmentInput, id?: string): Appointment {
  if (isAppointmentApiEnabled) throw new Error('Appointments in API mode must be saved through the appointment repository.');
  const records = getAppointments();
  const validatedInput = validateAppointmentInput(input, records, id);
  const now = new Date().toISOString();
  const record = { ...validatedInput, id: id ?? crypto.randomUUID(), createdAt: records.find(record => record.id === id)?.createdAt ?? now, updatedAt: now };
  localStorage.setItem(serviceStorageKeys.appointments, JSON.stringify(id ? records.map(existingAppointment => existingAppointment.id === id ? record : existingAppointment) : [...records, record]));
  return record;
}
export function cancelAppointment(id: string) {
  if (isAppointmentApiEnabled) throw new Error('Appointments in API mode must be changed through the appointment repository.');
  const records = getAppointments();
  if (!records.some(record => record.id === id)) throw new Error('missing');
  localStorage.setItem(serviceStorageKeys.appointments, JSON.stringify(records.map(record => record.id === id ? { ...record, status: 'cancelled', updatedAt: new Date().toISOString() } : record)));
}
export function deleteAppointment(id: string) {
  if (isAppointmentApiEnabled) throw new Error('Appointments in API mode must be changed through the appointment repository.');
  if (getInterventions().some(intervention => intervention.appointmentId === id)) throw new Error('linked');
  localStorage.setItem(serviceStorageKeys.appointments, JSON.stringify(getAppointments().filter(record => record.id !== id)));
}
export function calculateCosts(input: Pick<InterventionInput, 'parts' | 'laborHours' | 'hourlyRate' | 'pricing' | 'actualMinutes'>) {
  try {
    const parts = sumCents(input.parts.map(part => dollarLineCents(part.quantity, part.unitPrice) - (part.discountCents ?? 0)));
    const pricing = input.pricing;
    const labor = pricing?.method === 'fixed' ? pricing.fixedPriceCents
      : pricing?.method === 'estimate' ? pricing.manualPriceCents ?? 0
      : pricing ? input.actualMinutes !== undefined ? hourlyCents(pricing.appliedHourlyRateCents, input.actualMinutes)
        : hoursCents(pricing.appliedHourlyRateCents, input.laborHours)
      : dollarLineCents(input.laborHours, input.hourlyRate);
    return { partsCost: parts / 100, laborCost: labor / 100, subtotal: sumCents([parts, labor]) / 100 };
  } catch { return { partsCost: NaN, laborCost: NaN, subtotal: NaN }; }
}
export function saveIntervention(input: InterventionInput, id?: string): Intervention {
  validateAddress(input.addressDetails);
  validateClientVehicleAssociation(input.clientId, input.vehicleId);
  if (!isValidDate(input.startDate) || (input.endDate && (!isValidDate(input.endDate) || input.endDate < input.startDate))) throw new Error('dateRequired');
  if (!input.description.trim()) throw new Error('descriptionRequired');
  if (!interventionStatuses.includes(input.status)) throw new Error('statusInvalid');
  if (![input.laborHours, input.hourlyRate, ...input.parts.flatMap(part => [part.quantity, part.unitPrice])].every(amount => Number.isFinite(amount) && amount >= 0) || input.parts.some(part => !part.name.trim()) || !Number.isFinite(calculateCosts(input).subtotal)) throw new Error('amountInvalid');
  if (input.parts.some(part => [part.appliedCostCents, part.consumedCostCents, part.discountCents].some(value => value !== undefined && (!Number.isSafeInteger(value) || value < 0)))) throw new Error('amountInvalid');
  if (input.serviceId && (!input.pricing || (!getServiceById(input.serviceId)?.active && getInterventions().find(intervention => intervention.id === id)?.serviceId !== input.serviceId))) throw new Error('serviceRequired');
  if (input.pricing && (!appliedPricingSchema.safeParse(input.pricing).success || input.serviceId !== input.pricing.serviceId)) throw new Error('amountInvalid');
  if (input.actualMinutes !== undefined && (!Number.isInteger(input.actualMinutes) || input.actualMinutes < 0 || input.actualMinutes > 525600)) throw new Error('amountInvalid');
  if (input.pricing?.method === 'estimate' && input.pricing.manualPriceCents === null && input.status === 'completed') throw new Error('estimateRequired');
  if (input.appointmentId && !getAppointments().some(record => record.id === input.appointmentId && record.clientId === input.clientId && record.vehicleId === input.vehicleId)) throw new Error('associationInvalid');
  const records = getInterventions();
  if (id && !records.some(record => record.id === id)) throw new Error('missing');
  const now = new Date().toISOString();
  const record = { ...input, ...(input.addressDetails ? { addressDetails: normalizeAddress(input.addressDetails) } : {}), id: id ?? crypto.randomUUID(), createdAt: records.find(record => record.id === id)?.createdAt ?? now, updatedAt: now };
  saveInventoryIntervention(record);
  return record;
}
export function getVehicleHistory(vehicleId: string, today = new Date().toLocaleDateString('en-CA')) {
  return { appointments: getAppointments().filter(record => record.vehicleId === vehicleId && record.date <= today).sort((appointment, otherAppointment) => otherAppointment.date.localeCompare(appointment.date)), interventions: getInterventions().filter(intervention => intervention.vehicleId === vehicleId).sort((intervention, otherIntervention) => otherIntervention.startDate.localeCompare(intervention.startDate)) };
}
