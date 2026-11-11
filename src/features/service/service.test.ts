// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { calculateCosts, cancelAppointment, deleteAppointment, getAppointments, getInterventions, getVehicleHistory, saveAppointment, saveIntervention, schedulingPolicy } from './service.storage';
import type { AppointmentInput, InterventionInput } from './service.types';
let appointment: AppointmentInput;
let intervention: InterventionInput;
beforeEach(() => {
  vi.stubGlobal('localStorage', createTestStorage());
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: 'ABC' });
  appointment = { clientId: client.id, vehicleId: getVehicles()[0].id, date: '2026-11-11', startTime: '09:00', endTime: '10:00', serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'Change oil', address: '', notes: '', status: 'scheduled' };
  intervention = { clientId: client.id, vehicleId: appointment.vehicleId, appointmentId: '', startDate: appointment.date, endDate: '', description: 'Repair', diagnosis: '', parts: [{ id: 'p', name: 'Filter', quantity: 2, unitPrice: 12.25 }], laborHours: 1.5, hourlyRate: 80, status: 'inProgress', notes: '' };
  schedulingPolicy.preventOverlaps = true;
});
describe('appointments and interventions persistence', () => {
  it('creates, updates, cancels and deletes appointments with stable identity', () => {
    const created = saveAppointment(appointment);
    expect(getAppointments()).toEqual([created]);
    const updated = saveAppointment({ ...appointment, description: 'New description' }, created.id);
    expect(updated.createdAt).toBe(created.createdAt);
    expect(getAppointments()[0].description).toBe('New description');
    cancelAppointment(created.id);
    expect(getAppointments()[0].status).toBe('cancelled');
    deleteAppointment(created.id);
    expect(getAppointments()).toEqual([]);
  });
  it('rejects vehicles belonging to another client and missing owners', () => {
    const other = addClient({ firstName: 'Other', lastName: 'Owner', phone: '', email: '' }, { make: 'Honda', model: 'Civic', year: 2020, vin: '', licensePlate: '' });
    expect(() => saveAppointment({ ...appointment, clientId: other.id })).toThrow('vehicleRequired');
    expect(() => saveIntervention({ ...intervention, clientId: other.id })).toThrow('vehicleRequired');
    expect(() => saveAppointment({ ...appointment, clientId: '' })).toThrow('clientRequired');
  });
  it('validates dates, times and descriptions', () => {
    for (const change of [{ date: '' }, { date: '2026-02-30' }, { startTime: '' }, { endTime: '09:00' }, { endTime: '08:00' }, { endTime: '25:00' }, { description: ' ' }, { serviceId: '' }]) expect(() => saveAppointment({ ...appointment, ...change })).toThrow();
  });
  it('detects overlaps, permits adjacent slots, edits, cancellations and configurable parallel work', () => {
    const first = saveAppointment(appointment);
    saveAppointment(appointment, first.id);
    expect(() => saveAppointment({ ...appointment, startTime: '09:30', endTime: '10:30' })).toThrow('conflict');
    saveAppointment({ ...appointment, startTime: '10:00', endTime: '11:00' });
    cancelAppointment(first.id);
    saveAppointment(appointment);
    schedulingPolicy.preventOverlaps = false;
    saveAppointment(appointment);
    expect(getAppointments()).toHaveLength(4);
  });
  it('calculates parts, labor and subtotal and persists intervention edits', () => {
    expect(calculateCosts(intervention)).toEqual({ partsCost: 24.5, laborCost: 120, subtotal: 144.5 });
    const saved = saveIntervention(intervention);
    saveIntervention({ ...saved, laborHours: 2 }, saved.id);
    expect(getInterventions()).toHaveLength(1);
    expect(calculateCosts(getInterventions()[0]).subtotal).toBe(184.5);
    expect(() => saveIntervention({ ...intervention, hourlyRate: -1 })).toThrow('amountInvalid');
    expect(() => saveIntervention({ ...intervention, laborHours: NaN })).toThrow('amountInvalid');
    expect(() => saveIntervention({ ...intervention, endDate: '2026-01-01' })).toThrow('dateRequired');
  });
  it('validates appointment links and prevents dangling links on delete', () => {
    const a = saveAppointment(appointment);
    saveIntervention({ ...intervention, appointmentId: a.id });
    expect(() => deleteAppointment(a.id)).toThrow('linked');
    expect(() => saveIntervention({ ...intervention, appointmentId: 'missing' })).toThrow('associationInvalid');
  });
  it('derives vehicle history without duplicating data and excludes future appointments', () => {
    const a = saveAppointment(appointment);
    saveAppointment({ ...appointment, date: '2027-01-01' });
    const i = saveIntervention(intervention);
    expect(getVehicleHistory(appointment.vehicleId, '2026-11-11')).toEqual({ appointments: [a], interventions: [i] });
    expect(getVehicleHistory('other')).toEqual({ appointments: [], interventions: [] });
  });
  it('restores records from browser storage after reimport', async () => {
    saveAppointment(appointment); saveIntervention(intervention);
    vi.resetModules();
    const restored = await import('./service.storage');
    expect(restored.getAppointments()[0].description).toBe('Change oil');
    expect(restored.getInterventions()[0].description).toBe('Repair');
  });
  it('leaves existing records intact when writing fails', () => {
    const a = saveAppointment(appointment);
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(() => saveAppointment({ ...appointment, description: 'Changed' }, a.id)).toThrow('quota');
    expect(getAppointments()[0].description).toBe('Change oil');
  });
});
