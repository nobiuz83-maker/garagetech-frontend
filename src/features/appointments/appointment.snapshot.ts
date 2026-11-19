import type { Appointment } from '../service/service.types';
import type { GarageSettings } from '../settings/settings.types';

export const isAppointmentApiEnabled = import.meta.env.VITE_CLIENT_DATA_SOURCE === 'api' && import.meta.env.VITE_APPOINTMENT_DATA_SOURCE === 'api';
let appointments: Appointment[] = [];
let schedule: GarageSettings['appointments'] | null = null;

export function getAppointmentSnapshot(): Appointment[] {
  return appointments;
}

export function getAppointmentSchedule(): GarageSettings['appointments'] | null {
  return schedule;
}

export function replaceAppointmentSnapshot(records: Appointment[], nextSchedule: GarageSettings['appointments'] | null = schedule): void {
  appointments = records;
  schedule = nextSchedule;
}

export function clearAppointmentSnapshot(): void {
  appointments = [];
  schedule = null;
}
