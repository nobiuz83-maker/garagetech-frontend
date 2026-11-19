import { appointmentStartInstant } from '../appointments/appointment.time';
import { getAppointmentSchedule, isAppointmentApiEnabled } from '../appointments/appointment.snapshot';
import { normalizedSettings, validateSettings, validateServicePrice, SettingsValidationError } from './settings.validation';
import { addressSchema, normalizeAddress, validateAddress } from '../addresses/address.utils';
import { z } from 'zod';
import { getServiceById } from '../catalog/catalog.storage';
import type { AppliedPricing, GarageSettings, ServicePricing } from './settings.types';
export const SETTINGS_KEY = 'garagetech.settings.v1';
export const PRICING_KEY = 'garagetech.servicePricing.v1';
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const minutes = z.number().int().min(1).max(1439);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const tax = z.object({ registered: z.boolean(), ratePercent: z.number(), registrationEffectiveDate: z.string().optional(), rateEffectiveDate: z.string().optional() }).passthrough();
export const pricingSchema = z.object({
  serviceId: z.string().min(1), method: z.enum(['fixed', 'hourly', 'estimate']),
  fixedPriceCents: cents, hourlyRateCents: cents.nullable(), estimatedMinutes: minutes, currency: z.literal('CAD'),
});
export const appliedPricingSchema = pricingSchema.extend({
  serviceName: z.string(), appliedHourlyRateCents: cents, manualPriceCents: cents.nullable(),
});
const settingsSchema = z.object({
  garage: z.object({
    addressDetails: addressSchema.extend({latitude:z.number().optional(),longitude:z.number().optional()}).optional(),
    tradeName: z.string(), legalName: z.string(), street: z.string(), city: z.string(), province: z.string(),
    postalCode: z.string(), country: z.string(), phone: z.string(), email: z.string(),
    website: z.string(),
    neq: z.string(),
    gstNumber: z.string(), qstNumber: z.string(),
    logo: z.string(), currency: z.literal('CAD'),
  }).passthrough(),
  generalHourlyRateCents: z.number(),
  pricingAdjustments: z.object({ travelFeeCents:z.number(), minimumFeeCents:z.number(), discountCents:z.number(), surchargeCents:z.number() }).optional(),
  appointments: z.object({
    workDays:z.array(z.number()),openingTime:z.string(),closingTime:z.string(),defaultDurationMinutes:z.number(),intervalMinutes:z.number(),breakStart:z.string(),breakEnd:z.string(),preventOverlaps:z.boolean(),bookingLeadMinutes:z.number().optional(),
  }).passthrough(),
  taxes: z.object({ gst: tax, qst: tax }), preferences: z.object({ dateFormat: z.string() }).passthrough(),
}).passthrough();
export function defaultSettings(): GarageSettings {
  return {
    garage: { tradeName: 'ViCarTech', legalName: '', street: '', city: '', province: '', postalCode: '', country: '', phone: '', email: '', website: '', neq: '', gstNumber: '', qstNumber: '', logo: '', currency: 'CAD' },
    generalHourlyRateCents: 0,
    appointments: { workDays: [1, 2, 3, 4, 5], openingTime: '08:00', closingTime: '18:00', defaultDurationMinutes: 60, intervalMinutes: 0, breakStart: '', breakEnd: '', preventOverlaps: true },
    taxes: { gst: { registered: false, ratePercent: 5 }, qst: { registered: false, ratePercent: 9.975 } },
    preferences: { dateFormat: 'short' },
  };
}
function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  }
  catch {
    throw new Error('settingsStorage');
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  }
  catch {
    throw new Error('settingsStorage');
  }
}

export function getSettings(): GarageSettings {
  const data = read(SETTINGS_KEY);
  if (data === undefined) {
    const settings = defaultSettings();
    return isAppointmentApiEnabled && getAppointmentSchedule() ? { ...settings, appointments: getAppointmentSchedule()! } : settings;
  }
  const result = settingsSchema.safeParse(data);
  if (!result.success) throw new Error('settingsStorage');
  const settings = result.data as GarageSettings;
  return isAppointmentApiEnabled && getAppointmentSchedule() ? { ...settings, appointments: getAppointmentSchedule()! } : settings;
}

export function saveSettings(input: GarageSettings): void {
  const issues=validateSettings(input);
  if(issues.length)throw new SettingsValidationError(issues);
  validateAddress(input.garage.addressDetails);
  const normalized=normalizedSettings(input);
  const result = settingsSchema.safeParse(normalized);
  if (!result.success) throw new Error('settingsInvalid');
  write(SETTINGS_KEY, { ...result.data, garage: { ...result.data.garage, ...(input.garage.addressDetails ? { addressDetails: normalizeAddress(normalized.garage.addressDetails!) } : {}) } });
}

export function getAllPricing(): ServicePricing[] {
  const data = read(PRICING_KEY);
  if (data === undefined) return [];
  const result = z.array(pricingSchema.extend({fixedPriceCents:z.number(),hourlyRateCents:z.number().nullable(),estimatedMinutes:z.number()}).passthrough()).safeParse(data);
  if (!result.success || new Set(result.data.map(p => p.serviceId)).size !== result.data.length) throw new Error('settingsStorage');
  return result.data as ServicePricing[];
}

export function getServicePricing(serviceId: string): ServicePricing {
  return getAllPricing().find(p => p.serviceId === serviceId) ?? {
    serviceId, method: 'hourly', fixedPriceCents: 0, hourlyRateCents: null,
    estimatedMinutes: getSettings().appointments.defaultDurationMinutes, currency: 'CAD',
  };
}

export function saveServicePricing(input: ServicePricing) {
  if(validateServicePrice(input).length)throw new Error('pricingInvalid');
  const parsed = pricingSchema.safeParse(input);
  if (!parsed.success || !getServiceById(input.serviceId)) throw new Error('pricingInvalid');
  write(PRICING_KEY, [...getAllPricing().filter(p => p.serviceId !== input.serviceId), parsed.data]);
}

export function snapshotPricing(serviceId: string): AppliedPricing {
  const service = getServiceById(serviceId);
  if (!service) throw new Error('serviceRequired');
  const price = getServicePricing(serviceId);
  return {
    ...price, serviceName: service.nameFr || service.nameEn,
    appliedHourlyRateCents: price.hourlyRateCents ?? getSettings().generalHourlyRateCents, manualPriceCents: null
  };
}

export function timeMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function proposedEndTime(start: string, duration: number): string | null {
  if (!time.safeParse(start).success || !minutes.safeParse(duration).success) return null;
  const end = timeMinutes(start) + duration;
  return end < 1440 ? `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` : null;
}

export function validateAppointmentSchedule(input: { date: string; startTime: string; endTime: string }, settings: GarageSettings) {
  const schedule = settings.appointments;
  if(schedule.bookingLeadMinutes && (appointmentStartInstant(input.date, input.startTime)?.getTime() ?? NaN) < Date.now()+schedule.bookingLeadMinutes*60000) throw new Error('bookingLead');
  const weekday = new Date(`${input.date}T12:00:00`).getDay();
  if (!schedule.workDays.includes(weekday) || input.startTime < schedule.openingTime || input.endTime > schedule.closingTime
    || schedule.breakStart && input.startTime < schedule.breakEnd && input.endTime > schedule.breakStart) throw new Error('outsideHours');
}
