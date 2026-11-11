// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { addCustomService, CATALOG_STORAGE_KEY, deactivateService, getActiveServices, getAllServices, getServiceById, searchServices, serviceCategories, serviceName, setServiceActive, updateCustomService } from './catalog.storage';
import { appointmentServiceName } from './appointmentService';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getAppointments, saveAppointment } from '../service/service.storage';
import type { Appointment } from '../service/service.types';

beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => vi.unstubAllGlobals());
const customInput = { nameFr: 'Inspection de remorque', nameEn: 'Trailer inspection', categoryId: 'inspection' };

describe('service catalog', () => {
  it('ships 14 bilingual categories and unique permanent codes without duplicated services', () => {
    const services = getAllServices();
    expect(serviceCategories).toHaveLength(14);
    expect(services).toHaveLength(143);
    expect(new Set(services.map(s => s.id)).size).toBe(services.length);
    expect(new Set(services.map(s => s.code)).size).toBe(services.length);
    expect(services.every(s => s.nameFr && s.nameEn && s.categoryIds.includes(s.categoryId))).toBe(true);
    expect(getServiceById('ABS_DIAGNOSTICS')?.categoryIds).toEqual(['inspection', 'brakes']);
    expect(getServiceById('TPMS_PROGRAMMING')?.categoryIds).toEqual(['tires', 'programming']);
  });
  it.each(['ÉQUILIBRAGE', 'equilibrage', 'wheel balancing'])('finds French, English and unaccented names: %s', query => {
    expect(searchServices(query).map(s => s.id)).toContain('TIRE_BALANCING');
  });
  it('searches bilingual keywords, category aliases and multiword queries', () => {
    const brakes = searchServices('frein').map(s => s.id);
    for (const id of ['BRAKE_INSPECTION', 'BRAKE_PAD_REPLACEMENT', 'BRAKE_ROTOR_REPLACEMENT', 'BRAKE_CALIPER_REPLACEMENT', 'BRAKE_FLUID_BLEED', 'PARKING_BRAKE_REPAIR']) expect(brakes).toContain(id);
    const oil = searchServices('huile').map(s => s.id);
    for (const id of ['ENGINE_OIL_CHANGE', 'OIL_FILTER_REPLACEMENT', 'AUTOMATIC_TRANSMISSION_FLUID_CHANGE', 'DIFFERENTIAL_SERVICE']) expect(oil).toContain(id);
    expect(searchServices('oil transmission').map(s => s.id)).toContain('MANUAL_TRANSMISSION_FLUID_CHANGE');
  });
  it('filters by primary or secondary category', () => {
    expect(searchServices('ABS', 'brakes').map(s => s.id)).toContain('ABS_DIAGNOSTICS');
    expect(searchServices('ABS', 'mobile')).toEqual([]);
    expect(searchServices('', 'programming').map(s => s.id)).toContain('TPMS_PROGRAMMING');
  });
  it('creates, updates and restores custom services while preserving identity', async () => {
    const service = addCustomService(customInput);
    expect(service.custom).toBe(true);
    expect(service.code).toBe(`CUSTOM_${service.id}`);
    const updated = updateCustomService(service.id, { ...customInput, nameEn: 'Trailer safety check', categoryId: 'mobile' });
    expect(updated.id).toBe(service.id);
    expect(updated.code).toBe(service.code);
    expect(updated.createdAt).toBe(service.createdAt);
    vi.resetModules();
    const restored = await import('./catalog.storage');
    expect(restored.getServiceById(service.id)).toEqual(updated);
    expect(() => updateCustomService('GENERAL_INSPECTION', customInput)).toThrow('customOnly');
  });
  it('prevents normalized duplicates across both languages, categories and inactive entries', () => {
    addCustomService(customInput);
    expect(() => addCustomService({ ...customInput, nameFr: ' inspection de REMORQUE ', nameEn: '' })).toThrow('duplicate');
    expect(() => addCustomService({ ...customInput, nameFr: 'Trailer inspection', nameEn: '', categoryId: 'other' })).toThrow('duplicate');
    deactivateService('TIRE_BALANCING');
    expect(() => addCustomService({ ...customInput, nameFr: 'equilibrage des roues' })).toThrow('duplicate');
    expect(() => addCustomService({ ...customInput, nameFr: 'Remplacement du filtre d’habitacle' })).toThrow('duplicate');
  });
  it('falls back to the available name and validates custom names and categories', () => {
    const service = addCustomService({ nameFr: 'Service unique', nameEn: '', categoryId: 'other' });
    expect(serviceName(service, 'en-CA')).toBe('Service unique');
    expect(() => addCustomService({ ...customInput, nameFr: '', nameEn: ' ' })).toThrow('nameRequired');
    expect(() => addCustomService({ ...customInput, categoryId: 'invalid' })).toThrow('categoryRequired');
  });
  it('deactivates and reactivates seeds without losing their translated labels or identity', () => {
    deactivateService('ENGINE_OIL_CHANGE');
    expect(getActiveServices().some(s => s.id === 'ENGINE_OIL_CHANGE')).toBe(false);
    expect(getServiceById('ENGINE_OIL_CHANGE')?.nameEn).toBe('Engine oil change');
    expect(searchServices('Engine oil change')).toEqual([]);
    setServiceActive('ENGINE_OIL_CHANGE', true);
    expect(getServiceById('ENGINE_OIL_CHANGE')?.active).toBe(true);
  });
  it('does not overwrite corrupt or unwritable catalog storage', () => {
    localStorage.setItem(CATALOG_STORAGE_KEY, '{broken');
    expect(() => addCustomService(customInput)).toThrow('catalogStorage');
    expect(localStorage.getItem(CATALOG_STORAGE_KEY)).toBe('{broken');
    localStorage.clear();
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(() => addCustomService(customInput)).toThrow('catalogStorage');
    expect(getAllServices()).toHaveLength(143);
  });
});

function legacyAppointment(): Appointment {
  const client = addClient({ firstName: 'Ada', lastName: 'Test', email: '', phone: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: '' });
  return { id: 'legacy', clientId: client.id, vehicleId: getVehicles()[0].id, date: '2026-11-11', startTime: '09:00', endTime: '10:00', serviceType: 'Réparation spéciale ancienne', description: 'Keep this text', notes: 'Keep notes', address: '123 Test', status: 'scheduled', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z' };
}

describe('appointment catalog compatibility', () => {
  it('reads and edits legacy records without migration or loss and can explicitly associate a catalog service', () => {
    const legacy = legacyAppointment();
    const raw = JSON.stringify([legacy]); localStorage.setItem('garagetech.appointments', raw);
    expect(appointmentServiceName(getAppointments()[0], 'en-CA')).toBe(legacy.serviceType);
    expect(localStorage.getItem('garagetech.appointments')).toBe(raw);
    const edited = saveAppointment({ ...legacy, description: 'Updated' }, legacy.id);
    expect(edited.serviceId).toBeUndefined();
    expect(edited.serviceType).toBe(legacy.serviceType);
    expect(edited.createdAt).toBe(legacy.createdAt);
    const linked = saveAppointment({ ...edited, serviceId: 'ENGINE_OIL_CHANGE' }, legacy.id);
    expect(appointmentServiceName(linked, 'en-CA')).toBe('Engine oil change');
    expect(appointmentServiceName(linked, 'fr-CA')).toBe("Changement d'huile moteur");
    expect(linked.address).toBe(legacy.address);
    expect(linked.notes).toBe(legacy.notes);
    expect(getAppointments()).toHaveLength(1);
  });
  it('requires a real active service for new appointments but preserves existing inactive selections', () => {
    const legacy = legacyAppointment();
    expect(() => saveAppointment(legacy)).toThrow('serviceRequired');
    expect(() => saveAppointment({ ...legacy, serviceId: 'invalid' })).toThrow('serviceRequired');
    const created = saveAppointment({ ...legacy, serviceId: 'ENGINE_OIL_CHANGE' });
    deactivateService('ENGINE_OIL_CHANGE');
    expect(() => saveAppointment({ ...legacy, serviceId: 'ENGINE_OIL_CHANGE' })).toThrow('serviceRequired');
    expect(saveAppointment({ ...created, description: 'Updated' }, created.id).serviceId).toBe('ENGINE_OIL_CHANGE');
  });
});
