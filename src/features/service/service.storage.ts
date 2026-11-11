import { getServiceById } from '../catalog/catalog.storage';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { appointmentStatuses, interventionStatuses } from './service.types';
import type { Appointment, AppointmentInput, Intervention, InterventionInput } from './service.types';
const keys = { appointments: 'garagetech.appointments', interventions: 'garagetech.interventions' };
function read<T>(key: string): T[] {
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('storage');
  return data as T[];
}
export const getAppointments = () => read<Appointment>(keys.appointments);
export const getInterventions = () => read<Intervention>(keys.interventions);
function association(clientId: string, vehicleId: string) {
  if (!getClients().some(c => c.id === clientId)) throw new Error('clientRequired');
  if (!getVehicles().some(v => v.id === vehicleId && v.clientId === clientId)) throw new Error('vehicleRequired');
}
function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}
export const schedulingPolicy = { preventOverlaps: true };
export function saveAppointment(input: AppointmentInput, id?: string): Appointment {
  association(input.clientId, input.vehicleId);
  if (!validDate(input.date)) throw new Error('dateRequired');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.endTime <= input.startTime) throw new Error('timeInvalid');
  if (!input.description.trim()) throw new Error('descriptionRequired');
  if (!appointmentStatuses.includes(input.status)) throw new Error('statusInvalid');
  const records = getAppointments();
  if (id && !records.some(a => a.id === id)) throw new Error('missing');
  const existing = records.find(a => a.id === id);
  const service = input.serviceId ? getServiceById(input.serviceId) : undefined;
  if (input.serviceId) {
    if (!service || (!service.active && existing?.serviceId !== service.id)) throw new Error('serviceRequired');
  } else if (!existing || existing.serviceId || !input.serviceType.trim() || existing.serviceType !== input.serviceType) {
    throw new Error('serviceRequired');
  }
  const serviceType = service ? service.nameFr || service.nameEn : input.serviceType;
  if (schedulingPolicy.preventOverlaps && input.status !== 'cancelled' && records.some(a => a.id !== id && a.status !== 'cancelled' && a.date === input.date && a.startTime < input.endTime && input.startTime < a.endTime)) throw new Error('conflict');
  const now = new Date().toISOString();
  const record = { ...input, serviceType, id: id ?? crypto.randomUUID(), createdAt: records.find(a => a.id === id)?.createdAt ?? now, updatedAt: now };
  localStorage.setItem(keys.appointments, JSON.stringify(id ? records.map(a => a.id === id ? record : a) : [...records, record]));
  return record;
}
export function cancelAppointment(id: string) {
  const records = getAppointments();
  if (!records.some(a => a.id === id)) throw new Error('missing');
  localStorage.setItem(keys.appointments, JSON.stringify(records.map(a => a.id === id ? { ...a, status: 'cancelled', updatedAt: new Date().toISOString() } : a)));
}
export function deleteAppointment(id: string) {
  if (getInterventions().some(i => i.appointmentId === id)) throw new Error('linked');
  localStorage.setItem(keys.appointments, JSON.stringify(getAppointments().filter(a => a.id !== id)));
}
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function calculateCosts(input: Pick<InterventionInput, 'parts' | 'laborHours' | 'hourlyRate'>) {
  const partsCost = round(input.parts.reduce((sum, p) => sum + round(p.quantity * p.unitPrice), 0));
  const laborCost = round(input.laborHours * input.hourlyRate);
  return { partsCost, laborCost, subtotal: round(partsCost + laborCost) };
}
export function saveIntervention(input: InterventionInput, id?: string): Intervention {
  association(input.clientId, input.vehicleId);
  if (!validDate(input.startDate) || (input.endDate && (!validDate(input.endDate) || input.endDate < input.startDate))) throw new Error('dateRequired');
  if (!input.description.trim()) throw new Error('descriptionRequired');
  if (!interventionStatuses.includes(input.status)) throw new Error('statusInvalid');
  if (![input.laborHours, input.hourlyRate, ...input.parts.flatMap(p => [p.quantity, p.unitPrice])].every(n => Number.isFinite(n) && n >= 0) || input.parts.some(p => !p.name.trim()) || !Number.isFinite(calculateCosts(input).subtotal)) throw new Error('amountInvalid');
  if (input.appointmentId && !getAppointments().some(a => a.id === input.appointmentId && a.clientId === input.clientId && a.vehicleId === input.vehicleId)) throw new Error('associationInvalid');
  const records = getInterventions();
  if (id && !records.some(a => a.id === id)) throw new Error('missing');
  const now = new Date().toISOString();
  const record = { ...input, id: id ?? crypto.randomUUID(), createdAt: records.find(a => a.id === id)?.createdAt ?? now, updatedAt: now };
  localStorage.setItem(keys.interventions, JSON.stringify(id ? records.map(a => a.id === id ? record : a) : [...records, record]));
  return record;
}
export function getVehicleHistory(vehicleId: string, today = new Date().toLocaleDateString('en-CA')) {
  return { appointments: getAppointments().filter(a => a.vehicleId === vehicleId && a.date <= today).sort((a, b) => b.date.localeCompare(a.date)), interventions: getInterventions().filter(i => i.vehicleId === vehicleId).sort((a, b) => b.startDate.localeCompare(a.startDate)) };
}
