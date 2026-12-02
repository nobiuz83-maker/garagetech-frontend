import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { companyHeaders } from '../../app/api/companyHeaders';
import { getAppointments } from '../service/service.storage';
import { getSettings } from '../settings/settings.storage';
import type { GarageSettings } from '../settings/settings.types';
import { getAppointmentSnapshot, getAppointmentSchedule, isAppointmentApiEnabled } from './appointment.snapshot';
import { appointmentStartInstant } from './appointment.time';

const slotSchema = z.object({
  startTime: z.string(), endTime: z.string(), status: z.enum(['available', 'unavailable', 'closed']),
  reason: z.string().nullable(), nextAvailableStartTime: z.string().nullable().optional(),
});
const daySchema = z.object({
  date: z.iso.date(), isOpen: z.boolean(), openingTime: z.string(), closingTime: z.string(),
  status: z.enum(['available', 'partial', 'unavailable', 'closed']),
  availableSlots: z.number().int().nonnegative(), totalSlots: z.number().int().nonnegative(), slots: z.array(slotSchema),
});
const responseSchema = z.object({ data: z.object({
  timeZone: z.string(), slotStepMinutes: z.number().int().positive(), days: z.array(daySchema),
}) });

export type AppointmentSlot = z.infer<typeof slotSchema>;
export type AppointmentAvailabilityDay = z.infer<typeof daySchema>;
export type AppointmentAvailability = z.infer<typeof responseSchema>['data'];

export async function loadAppointmentAvailability(
  from: string,
  to: string,
  durationMinutes: number,
  excludeId?: string,
): Promise<AppointmentAvailability> {
  if (isAppointmentApiEnabled) {
    const parameters = new URLSearchParams({ from, to, durationMinutes: String(durationMinutes) });
    if (excludeId) parameters.set('excludeId', excludeId);
    const response = responseSchema.safeParse(await requestApi(
      `/api/v1/appointment-availability?${parameters.toString()}`, 'GET', undefined, 'protected', companyHeaders(),
    ));
    if (!response.success) throw new ApiError(200, 'api:invalidResponse');
    return response.data.data;
  }

  return calculateLocalAvailability(from, to, durationMinutes, excludeId);
}

function calculateLocalAvailability(from: string, to: string, durationMinutes: number, excludeId?: string): AppointmentAvailability {
  const schedule = getAppointmentSchedule() ?? getSettings().appointments ?? getLocalSchedule();
  const slotStepMinutes = 15;
  const appointments = (isAppointmentApiEnabled ? getAppointmentSnapshot() : getAppointments())
    .filter((appointment) => appointment.id !== excludeId && appointment.status !== 'cancelled');
  const days: AppointmentAvailabilityDay[] = [];
  const openingMinute = toMinutes(schedule.openingTime);
  const closingMinute = toMinutes(schedule.closingTime);
  const firstSlotMinute = Math.ceil(openingMinute / slotStepMinutes) * slotStepMinutes;
  const startDate = new Date(`${from}T12:00:00Z`);
  const endDate = new Date(`${to}T12:00:00Z`);
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(now);

  for (const date = new Date(startDate); date <= endDate; date.setUTCDate(date.getUTCDate() + 1)) {
    const dateKey = date.toISOString().slice(0, 10);
    const isWorkDay = schedule.workDays.includes(date.getUTCDay());
    const isOpen = isWorkDay && openingMinute < closingMinute;
    const isPastDate = dateKey < today;
    const sameDayAppointments = appointments.filter((appointment) => appointment.date === dateKey);
    const slots: AppointmentSlot[] = [];
    let availableSlots = 0;
    let totalSlots = 0;

    for (let startMinute = firstSlotMinute; isOpen && startMinute < closingMinute; startMinute += slotStepMinutes) {
      const endMinute = startMinute + durationMinutes;
      const startTime = formatTime(startMinute);
      const endTime = formatTime(endMinute);
      let reason: string | null = null;
      if (isPastDate) reason = 'past';
      else if (!isWorkDay || endMinute > 1440 || startMinute < toMinutes(schedule.openingTime) || endMinute > toMinutes(schedule.closingTime)) reason = 'closed';
      else if (schedule.breakStart && schedule.breakEnd && startMinute < toMinutes(schedule.breakEnd) && endMinute > toMinutes(schedule.breakStart)) reason = 'break';
      else {
        const startInstant = appointmentStartInstant(dateKey, startTime);
        const endInstant = appointmentStartInstant(dateKey, endTime);
        if (!startInstant || !endInstant) reason = 'timeInvalid';
        else if (startInstant <= now) reason = 'lead';
        else {
          totalSlots += 1;
          const hasConflict = sameDayAppointments.some((appointment) =>
            schedule.preventOverlaps
            && startMinute < toMinutes(appointment.endTime) + schedule.intervalMinutes
            && endMinute > toMinutes(appointment.startTime) - schedule.intervalMinutes,
          );
          if (hasConflict) reason = 'occupied';
        }
      }
      const status: AppointmentSlot['status'] = reason === null ? 'available' : reason === 'occupied' ? 'unavailable' : 'closed';
      if (status === 'available') availableSlots += 1;
      slots.push({ startTime, endTime, status, reason });
    }

    const status: AppointmentAvailabilityDay['status'] = isPastDate || !isOpen ? 'closed'
      : totalSlots === 0 ? 'unavailable'
        : availableSlots === totalSlots ? 'available'
          : availableSlots > 0 ? 'partial' : 'unavailable';
    days.push({ date: dateKey, isOpen, openingTime: schedule.openingTime, closingTime: schedule.closingTime, status, availableSlots, totalSlots, slots: from === to ? slots : [] });
  }

  return { timeZone: 'America/Toronto', slotStepMinutes, days };
}

function getLocalSchedule(): GarageSettings['appointments'] {
  return {
    workDays: [1, 2, 3, 4, 5], openingTime: '08:00', closingTime: '18:00', defaultDurationMinutes: 60,
    intervalMinutes: 0, breakStart: '', breakEnd: '', preventOverlaps: true,
  };
}

function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function formatTime(minutes: number): string {
  if (minutes >= 1440) return '23:59';
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
