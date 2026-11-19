// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { appointmentSchema } from './appointment.schema';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import { requestApi } from '../../app/api/httpClient';
import { replaceClientVehicleSnapshot } from '../../app/api/clientVehicleSnapshot';
import { clearAppointmentSnapshot, getAppointmentSnapshot } from './appointment.snapshot';
import type { Appointment } from '../service/service.types';
import AppointmentsPage from './AppointmentsPage';

vi.mock('@mui/icons-material', () => ({ Add: () => null, Delete: () => null, Edit: () => null }));
vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi: vi.fn() }));
vi.mock('../../app/api/clientVehicleSnapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/clientVehicleSnapshot')>(), isClientApiEnabled: true }));
vi.mock('./appointment.snapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('./appointment.snapshot')>(), isAppointmentApiEnabled: true }));
const clientId = 'c18b0532-89cd-4df3-8c0a-172246f99101';
const vehicleId = 'c18b0532-89cd-4df3-8c0a-172246f99102';
let records: Appointment[];
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubGlobal('localStorage', createTestStorage());
  await i18n.changeLanguage('fr-CA');
  clearAppointmentSnapshot();
  records = [];
  const createdAt = '2026-11-13T12:00:00.000Z';
  replaceClientVehicleSnapshot({ clients: [{ id: clientId, firstName: 'Ada', lastName: 'Test', email: '', phone: '', createdAt }],
    vehicles: [{ id: vehicleId, clientId, make: 'Mazda', model: '3', year: 2025, vin: '', licensePlate: '', createdAt }] });
  vi.mocked(requestApi).mockImplementation(async (path, method, body) => {
    if (path === '/api/v1/appointments' && method === 'POST') {
      const input = z.record(z.string(), z.unknown()).parse(body);
      records = [appointmentSchema.parse({ ...input, addressDetails: input.addressDetails ?? undefined, serviceId: input.serviceId ?? undefined, id: crypto.randomUUID(), createdAt, updatedAt: createdAt, version: 1 })];
      return { data: records[0] };
    }
    if (path.endsWith('/cancel')) {
      records = records.map((appointment) => ({ ...appointment, status: 'cancelled', version: 2 }));
      return { data: records[0] };
    }
    if (path.startsWith('/api/v1/appointments?')) return { data: records, meta: { current_page: 1, last_page: 1, total: records.length } };
    if (path === '/api/v1/appointment-schedule') return { data: null };
    throw new Error(`Unexpected request: ${path}`);
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('creates and cancels through the existing form, calendar and server repository', async () => {
  const user = userEvent.setup();
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter un rendez-vous' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('combobox', { name: /Client/ }));
  await user.click(await screen.findByRole('option', { name: 'Ada Test' }));
  await user.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
  await user.click(await screen.findByRole('option', { name: /Mazda 3/ }));
  await user.type(within(dialog).getByRole('combobox', { name: /Type de service/ }), 'Oil');
  await user.click(await screen.findByRole('option', { name: "Changement d'huile moteur" }));
  fireEvent.change(within(dialog).getByLabelText(/^Date/), { target: { value: '2027-01-12' } });
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Persisted appointment');
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await screen.findByRole('button', { name: 'Annuler le rendez-vous' });
  expect(getAppointmentSnapshot()[0].description).toBe('Persisted appointment');
  expect(localStorage.getItem('garagetech.appointments')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Calendrier' }));
  await user.click(screen.getByRole('button', { name: 'Liste' }));
  await user.click(screen.getByRole('button', { name: 'Annuler le rendez-vous' }));
  await screen.findByText('Annulé');
  expect(getAppointmentSnapshot()[0].status).toBe('cancelled');
});

it('requires an explicit confirmation before importing browser appointments', async () => {
  const user = userEvent.setup();
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Importer les rendez-vous de ce navigateur' }));
  expect(within(screen.getByRole('dialog')).getByText(/sauvegarde JSON/)).toBeTruthy();
  expect(requestApi).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));
  expect(requestApi).not.toHaveBeenCalled();
});
