// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { replaceClientVehicleSnapshot } from '../../app/api/clientVehicleSnapshot';
import { createTestStorage } from '../../test/storage';
import type { Appointment } from '../service/service.types';
import { archiveApiVehicle } from '../clients/client.repository';
import { clearAppointmentSnapshot, getAppointmentSnapshot, replaceAppointmentSnapshot } from './appointment.snapshot';
import { importLocalAppointments, refreshAppointmentSnapshot, saveApiAppointment } from './appointment.repository';

vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi: vi.fn() }));
vi.mock('../../app/api/companyHeaders', () => ({
  companyHeaders: () => ({ 'X-Company-ID': 'c18b0532-89cd-4df3-8c0a-172246f99101' }),
  companyWriteHeaders: () => ({ 'X-Company-ID': 'c18b0532-89cd-4df3-8c0a-172246f99101', 'Idempotency-Key': 'test-operation' }),
}));
vi.mock('../../app/api/clientVehicleSnapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/clientVehicleSnapshot')>(), isClientApiEnabled: true }));
vi.mock('./appointment.snapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('./appointment.snapshot')>(), isAppointmentApiEnabled: true }));

const clientId = 'c18b0532-89cd-4df3-8c0a-172246f99101';
const vehicleId = 'c18b0532-89cd-4df3-8c0a-172246f99102';
const appointment: Appointment = {
  id: 'c18b0532-89cd-4df3-8c0a-172246f99103', clientId, vehicleId,
  date: '2027-01-12', startTime: '09:00', endTime: '10:00', status: 'scheduled', serviceId: 'ENGINE_OIL_CHANGE',
  serviceType: 'Oil', description: 'Oil change', address: '', notes: '', version: 1,
  createdAt: '2026-11-13T12:00:00.000Z', updatedAt: '2026-11-13T12:00:00.000Z',
};
function collection(records: Appointment[]) {
  return { data: records, meta: { current_page: 1, last_page: 1, total: records.length } };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('localStorage', createTestStorage());
  clearAppointmentSnapshot();
  replaceClientVehicleSnapshot({ clients: [{ id: clientId, firstName: 'Ada', lastName: 'Test', email: '', phone: '', createdAt: appointment.createdAt }],
    vehicles: [{ id: vehicleId, clientId, make: 'Mazda', model: '3', year: 2025, vin: '', licensePlate: '', createdAt: appointment.createdAt }] });
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Appointment API repository', () => {
  it('saves the existing contract with its version and publishes the refreshed records', async () => {
    replaceAppointmentSnapshot([appointment]);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: appointment })
      .mockResolvedValueOnce(collection([{ ...appointment, description: 'Updated', version: 2 }]))
      .mockResolvedValueOnce({ data: null });
    await saveApiAppointment({ ...appointment, description: 'Updated' }, appointment.id);
    expect(requestApi).toHaveBeenNthCalledWith(1, `/api/v1/appointments/${appointment.id}`, 'PUT', expect.objectContaining({ version: 1, description: 'Updated' }), 'protected', expect.objectContaining({ 'X-Company-ID': expect.any(String), 'Idempotency-Key': expect.any(String) }));
    expect(getAppointmentSnapshot()[0].description).toBe('Updated');
    expect(getAppointmentSnapshot()[0].version).toBe(2);
    expect(localStorage.getItem('garagetech.appointments')).toBeNull();
  });

  it('preserves a server appointment whose custom service is unavailable in this browser', async () => {
    const remoteAppointment = { ...appointment, serviceId: 'CUSTOM_FROM_ANOTHER_BROWSER', serviceType: 'Custom work' };
    replaceAppointmentSnapshot([remoteAppointment]);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: remoteAppointment })
      .mockResolvedValueOnce(collection([remoteAppointment])).mockResolvedValueOnce({ data: null });
    await saveApiAppointment({ ...remoteAppointment, notes: 'Updated' }, remoteAppointment.id);
    expect(requestApi).toHaveBeenNthCalledWith(1, `/api/v1/appointments/${remoteAppointment.id}`, 'PUT', expect.objectContaining({ serviceId: 'CUSTOM_FROM_ANOTHER_BROWSER', serviceType: 'Custom work' }), 'protected', expect.objectContaining({ 'X-Company-ID': expect.any(String), 'Idempotency-Key': expect.any(String) }));
  });

  it('refuses invalid associations and times before sending a request', async () => {
    await expect(saveApiAppointment({ ...appointment, vehicleId: 'foreign' })).rejects.toThrow('vehicleRequired');
    await expect(saveApiAppointment({ ...appointment, endTime: '08:00' })).rejects.toThrow('timeInvalid');
    expect(requestApi).not.toHaveBeenCalled();
  });

  it('retains the confirmed snapshot on concurrent update failure', async () => {
    replaceAppointmentSnapshot([appointment]);
    vi.mocked(requestApi).mockRejectedValue(new ApiError(409, 'api:concurrentUpdate'));
    await expect(saveApiAppointment({ ...appointment, notes: 'Changed' }, appointment.id)).rejects.toMatchObject({ translationKey: 'api:concurrentUpdate' });
    expect(getAppointmentSnapshot()[0].notes).toBe('');
  });

  it('does not publish incomplete or inconsistent pagination', async () => {
    replaceAppointmentSnapshot([appointment]);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: [appointment], meta: { current_page: 1, last_page: 2, total: 2 } })
      .mockResolvedValueOnce({ data: [], meta: { current_page: 2, last_page: 2, total: 3 } });
    await expect(refreshAppointmentSnapshot()).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
    expect(getAppointmentSnapshot()).toEqual([appointment]);
  });

  it('backs up and imports the untouched originals while retaining all browser data', async () => {
    const original = JSON.stringify([{ ...appointment, historicalProperty: { original: '  exact  ' } }]);
    localStorage.setItem('garagetech.appointments', original);
    vi.mocked(requestApi).mockResolvedValueOnce({ data: { createdAppointments: 1, skippedAppointments: 0 } })
      .mockResolvedValueOnce(collection([appointment])).mockResolvedValueOnce({ data: null });
    const report = await importLocalAppointments();
    expect(report.createdAppointments).toBe(1);
    expect(report.backupFileName).toMatch(/^vicartech-appointments-/);
    expect(requestApi).toHaveBeenNthCalledWith(1, '/api/v1/appointments/import', 'POST', { appointments: JSON.parse(original) }, 'protected', expect.objectContaining({ 'X-Company-ID': expect.any(String), 'Idempotency-Key': expect.any(String) }));
    expect(localStorage.getItem('garagetech.appointments')).toBe(original);
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  });

  it('does not import when a backup cannot be saved or references are unresolved', async () => {
    localStorage.setItem('garagetech.appointments', JSON.stringify([{ ...appointment, clientId: crypto.randomUUID() }]));
    await expect(importLocalAppointments()).rejects.toMatchObject({ translationKey: 'api:unresolvedReferences' });
    localStorage.setItem('garagetech.appointments', JSON.stringify([appointment]));
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Storage full'); });
    await expect(importLocalAppointments()).rejects.toMatchObject({ translationKey: 'api:backupFailed' });
    expect(requestApi).not.toHaveBeenCalled();
  });

  it('protects the last active vehicle immediately in API mode', async () => {
    await expect(archiveApiVehicle(vehicleId)).rejects.toThrow('LAST_VEHICLE_REQUIRED');
    expect(requestApi).not.toHaveBeenCalled();
  });
});
