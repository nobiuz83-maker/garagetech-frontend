// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { defaultSettings, getSettings, getServicePricing, getAllPricing, saveServicePricing, saveSettings, snapshotPricing, SETTINGS_KEY, PRICING_KEY, proposedEndTime } from './settings.storage';
import { toCents, hourlyCents, hoursCents, sumCents } from './money';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { calculateCosts, getAppointments, getInterventions, saveAppointment, saveIntervention } from '../service/service.storage';
import type { AppointmentInput, InterventionInput } from '../service/service.types';
import { applyServicePricing } from './interventionPricing';
import { getServiceById, setServiceActive, updateService } from '../catalog/catalog.storage';

beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function validSettings(){const settings=defaultSettings();settings.garage.legalName='Ada Test';return settings;}
const serviceId = 'ENGINE_OIL_CHANGE';
function records() {
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: '' });
  const base = { clientId: client.id, vehicleId: getVehicles()[0].id };
  const appointment: AppointmentInput = { ...base, serviceId, serviceType: 'Oil', date: '2026-11-11', startTime: '09:00', endTime: '10:00', description: 'Oil change', address: '', notes: '', status: 'scheduled' };
  const intervention: InterventionInput = { ...base, appointmentId: '', startDate: '2026-11-11', endDate: '', description: 'Oil change', diagnosis: '', parts: [], laborHours: 0, hourlyRate: 0, status: 'planned', notes: '' };
  return { appointment, intervention };
}

describe('settings and catalog persistence', () => {
  it('keeps all unspecified garage fields empty, CAD, and independent disabled reference taxes', () => {
    const settings = getSettings();
    expect(settings.garage.tradeName).toBe('ViCarTech');
    expect(settings.garage.currency).toBe('CAD');
    expect(Object.entries(settings.garage).filter(([key]) => !['tradeName', 'currency'].includes(key)).every(([, value]) => value === '')).toBe(true);
    expect(settings.taxes).toEqual({ gst: { registered: false, ratePercent: 5 }, qst: { registered: false, ratePercent: 9.975 } });
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  });
  it('persists garage details, general rates and independent tax switches after module reload', async () => {
    const settings = validSettings(); settings.garage.email = 'garage@example.ca'; settings.generalHourlyRateCents = 12345;
    settings.garage.gstNumber='123456789RT0001'; settings.taxes.gst.registered = true; settings.taxes.qst.ratePercent = 8.125;
    saveSettings(settings); vi.resetModules();
    const restored = await import('./settings.storage');
    expect(restored.getSettings()).toEqual(settings);
    expect(restored.getSettings().taxes.qst.registered).toBe(false);
  });
  it('validates negative amounts, fractional minutes, schedules, missing break endpoints, days and tax rates', () => {
    for (const change of [
      (s: ReturnType<typeof defaultSettings>) => { s.generalHourlyRateCents = -1; },
      (s: ReturnType<typeof defaultSettings>) => { s.appointments.defaultDurationMinutes = 1.5; },
      (s: ReturnType<typeof defaultSettings>) => { s.appointments.closingTime = '07:00'; },
      (s: ReturnType<typeof defaultSettings>) => { s.appointments.breakStart = '12:00'; },
      (s: ReturnType<typeof defaultSettings>) => { s.appointments.workDays = []; },
      (s: ReturnType<typeof defaultSettings>) => { s.taxes.gst.ratePercent = -1; },
      (s: ReturnType<typeof defaultSettings>) => { s.taxes.qst.ratePercent = 101; },
      (s: ReturnType<typeof defaultSettings>) => { s.garage.email = 'bad'; },
      (s: ReturnType<typeof defaultSettings>) => { s.garage.logo = 'javascript:alert(1)'; },
    ]) { const settings = validSettings(); change(settings); expect(() => saveSettings(settings)).toThrow('settingsInvalid'); }
  });
  it('preserves corrupt settings and rates and reports write failures', () => {
    localStorage.setItem(SETTINGS_KEY, '{broken'); expect(() => getSettings()).toThrow('settingsStorage');
    expect(localStorage.getItem(SETTINGS_KEY)).toBe('{broken');
    localStorage.setItem(PRICING_KEY, '[{}]'); expect(() => getAllPricing()).toThrow('settingsStorage');
    localStorage.clear(); vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(() => saveSettings(validSettings())).toThrow('settingsStorage');
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  });
  it('allows editing predefined services while retaining their codes and historical references', () => {
    const original = getServiceById(serviceId)!;
    updateService(serviceId, { nameFr: 'Vidange ViCarTech', nameEn: 'ViCarTech oil service', categoryId: original.categoryId, keywords: ['oil', 'huile'] });
    expect(getServiceById(serviceId)?.code).toBe(original.code);
    expect(getServiceById(serviceId)?.nameFr).toBe('Vidange ViCarTech');
    setServiceActive(serviceId, false); expect(getServiceById(serviceId)?.nameFr).toBe('Vidange ViCarTech');
    expect(getServiceById(serviceId)?.active).toBe(false);
  });
  it('stores and validates service rates and uses general hourly-rate inheritance', () => {
    const settings = validSettings(); settings.generalHourlyRateCents = 12000; saveSettings(settings);
    const price = getServicePricing(serviceId); expect(price.hourlyRateCents).toBeNull();
    saveServicePricing({ ...price, estimatedMinutes: 45 }); expect(snapshotPricing(serviceId).appliedHourlyRateCents).toBe(12000);
    saveServicePricing({ ...price, hourlyRateCents: 9500 }); expect(snapshotPricing(serviceId).appliedHourlyRateCents).toBe(9500);
    expect(() => saveServicePricing({ ...price, estimatedMinutes: 0 })).toThrow('pricingInvalid');
    expect(() => saveServicePricing({ ...price, fixedPriceCents: 12.5 })).toThrow('pricingInvalid');
    expect(() => saveServicePricing({ ...price, serviceId: 'invalid' })).toThrow('pricingInvalid');
  });
});
describe('exact CAD pricing and immutable intervention snapshots', () => {
  it('uses exact integer cents and half-up rounding', () => {
    expect(toCents('0.29')).toBe(29); expect(toCents('123.45')).toBe(12345);
    expect(hourlyCents(10001, 30)).toBe(5001); expect(hoursCents(9999, 1.5)).toBe(14999);
    expect(sumCents([10, 20])).toBe(30);
    expect(() => toCents('1.005')).toThrow('amountInvalid');
    expect(() => sumCents([Number.MAX_SAFE_INTEGER, 1])).toThrow('amountInvalid');
  });
  it('calculates hourly, fixed and manual estimated charges and preserves old prices across catalog and settings updates', () => {
    const { intervention } = records(); const settings = validSettings(); settings.generalHourlyRateCents = 12000; saveSettings(settings);
    saveServicePricing({ ...getServicePricing(serviceId), estimatedMinutes: 45 });
    const draft = applyServicePricing(intervention, serviceId);
    expect(draft.actualMinutes).toBe(45); expect(calculateCosts(draft).laborCost).toBe(90);
    const saved = saveIntervention({ ...draft, actualMinutes: 30, laborHours: 0.5 });
    expect(calculateCosts(saved).laborCost).toBe(60);
    settings.generalHourlyRateCents = 20000; saveSettings(settings);
    saveServicePricing({ ...getServicePricing(serviceId), hourlyRateCents: 30000, estimatedMinutes: 90 });
    updateService(serviceId, { nameFr: 'Nouveau nom', nameEn: '', categoryId: 'maintenance' });
    setServiceActive(serviceId, false);
    const historic = getInterventions()[0]; expect(calculateCosts(historic).laborCost).toBe(60);
    expect(historic.pricing?.serviceName).toBe("Changement d'huile moteur");
    expect(saveIntervention({ ...historic, notes: 'Edited notes' }, historic.id).pricing).toEqual(saved.pricing);
    const fixed = { ...draft, pricing: { ...draft.pricing!, method: 'fixed' as const, fixedPriceCents: 12999 }, actualMinutes: 200 };
    expect(calculateCosts(fixed).laborCost).toBe(129.99);
    const estimate = { ...draft, pricing: { ...draft.pricing!, method: 'estimate' as const, manualPriceCents: 19995 } };
    expect(calculateCosts(estimate).laborCost).toBe(199.95);
  });
  it('requires an agreed estimate before completion and never applies configured taxes to costs', () => {
    const { intervention } = records(); const settings = validSettings(); settings.garage.gstNumber='123456789RT0001'; settings.taxes.gst.registered = true; settings.garage.qstNumber='1234567890TQ0001'; settings.taxes.qst.registered = true; saveSettings(settings);
    saveServicePricing({ ...getServicePricing(serviceId), method: 'estimate' });
    const draft = applyServicePricing(intervention, serviceId);
    expect(() => saveIntervention({ ...draft, status: 'completed' })).toThrow('estimateRequired');
    const saved = saveIntervention({ ...draft, pricing: { ...draft.pricing!, manualPriceCents: 10000 }, status: 'completed' });
    expect(calculateCosts(saved).subtotal).toBe(100);
  });
  it('reads legacy interventions without mutation and computes their original hourly costs', () => {
    const { intervention } = records(); const legacy = { ...intervention, id: 'legacy', laborHours: 1.5, hourlyRate: 80, parts: [{ id: 'part', name: 'Filter', quantity: 3, unitPrice: 0.1 }], createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const raw = JSON.stringify([legacy]); localStorage.setItem('garagetech.interventions', raw);
    expect(calculateCosts(getInterventions()[0])).toEqual({ partsCost: 0.3, laborCost: 120, subtotal: 120.3 });
    expect(localStorage.getItem('garagetech.interventions')).toBe(raw);
    expect(calculateCosts({ ...legacy, laborHours: 2, hourlyRate: 100.125, parts: [{ id: 'p', name: 'Legacy part', quantity: 3, unitPrice: 0.333 }] })).toEqual({ partsCost: 1, laborCost: 200.25, subtotal: 201.25 });
  });
});
describe('appointment durations and schedules', () => {
  it('proposes end times, rejects invalid or cross-midnight durations', () => {
    expect(proposedEndTime('09:15', 45)).toBe('10:00'); expect(proposedEndTime('23:45', 30)).toBeNull();
    expect(proposedEndTime('bad', 30)).toBeNull(); expect(proposedEndTime('09:00', 0)).toBeNull();
  });
  it('enforces configured working days, opening hours, breaks, gaps and overlap switch', () => {
    const { appointment } = records(); const settings = validSettings();
    settings.appointments.breakStart = '12:00'; settings.appointments.breakEnd = '13:00'; settings.appointments.intervalMinutes = 15; saveSettings(settings);
    saveAppointment(appointment);
    expect(() => saveAppointment({ ...appointment, startTime: '10:00', endTime: '11:00' })).toThrow('conflict');
    saveAppointment({ ...appointment, startTime: '10:15', endTime: '11:00' });
    expect(() => saveAppointment({ ...appointment, startTime: '12:00', endTime: '13:00' })).toThrow('outsideHours');
    expect(() => saveAppointment({ ...appointment, startTime: '07:00', endTime: '08:00' })).toThrow('outsideHours');
    expect(() => saveAppointment({ ...appointment, date: '2026-11-15' })).toThrow('outsideHours');
    settings.appointments.preventOverlaps = false; saveSettings(settings); saveAppointment(appointment);
    expect(getAppointments()).toHaveLength(3);
  });
  it('preserves historical appointments when opening hours change', () => {
    const { appointment } = records(); const saved = saveAppointment(appointment);
    const settings = validSettings(); settings.appointments.openingTime = '11:00'; saveSettings(settings);
    expect(saveAppointment({ ...saved, notes: 'Updated' }, saved.id).startTime).toBe('09:00');
  });
});
