// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { todayInToronto } from './appointment.time';
import { z } from 'zod';
import { appointmentSchema } from './appointment.schema';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import { requestApi } from '../../app/api/httpClient';
import { replaceClientVehicleSnapshot } from '../../app/api/clientVehicleSnapshot';
import { clearAppointmentSnapshot, getAppointmentSnapshot } from './appointment.snapshot';
import type { Appointment } from '../service/service.types';
import AppointmentsPage from './AppointmentsPage';
import { setCompanySelection } from '../companies/companySelection';

vi.mock('@mui/icons-material', () => ({ Add: () => null, Delete: () => null, Edit: () => null }));
vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi: vi.fn() }));
vi.mock('../../app/api/clientVehicleSnapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/clientVehicleSnapshot')>(), isClientApiEnabled: true }));
vi.mock('./appointment.snapshot', async (importOriginal) => ({ ...await importOriginal<typeof import('./appointment.snapshot')>(), isAppointmentApiEnabled: true }));
const clientId = 'c18b0532-89cd-4df3-8c0a-172246f99101';
const vehicleId = 'c18b0532-89cd-4df3-8c0a-172246f99102';
let records: Appointment[];
let nextWorkday: string;
let followingWorkday: string;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
  vi.stubEnv('VITE_APPOINTMENT_DATA_SOURCE', 'api');
  setCompanySelection('synthetic-user', 'c18b0532-89cd-4df3-8c0a-172246f99103');
  const currentDate = new Date(`${todayInToronto()}T12:00:00Z`);
  while ([0, 6].includes(currentDate.getUTCDay())) currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  while ([0, 6].includes(currentDate.getUTCDay())) currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  nextWorkday = currentDate.toISOString().slice(0, 10);
  currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  while ([0, 6].includes(currentDate.getUTCDay())) currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  followingWorkday = currentDate.toISOString().slice(0, 10);
  vi.stubGlobal('localStorage', createTestStorage());
  await i18n.changeLanguage('fr-CA');
  clearAppointmentSnapshot();
  records = [];
  const createdAt = '2026-11-13T12:00:00.000Z';
  replaceClientVehicleSnapshot({ clients: [{ id: clientId, firstName: 'Ada', lastName: 'Test', email: '', phone: '', createdAt }],
    vehicles: [{ id: vehicleId, clientId, make: 'Mazda', model: '3', year: 2025, vin: '', licensePlate: '', createdAt }] });
  vi.mocked(requestApi).mockImplementation(async (path, method, body) => {
    if (path === '/api/v1/appointment-notification-settings') return { data: { emailEnabled: false, smsEnabled: false, confirmationEnabled: true, reminderEnabled: true, reminderHours: 24, onlineCancellationEnabled: true, garageEmail: '', senderName: 'ViCarTech', language: 'fr' } };
    if (path === '/api/v1/appointment-notification-providers') return { data: { emailConfigured: false, smsConfigured: false } };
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
    if (path.startsWith('/api/v1/appointment-availability?')) {
      const query = new URLSearchParams(path.split('?')[1]);
      const from = query.get('from') ?? '2027-01-12';
      const to = query.get('to') ?? from;
      const duration = Number(query.get('durationMinutes') ?? 60);
      const dayRecords = [];
      for (const date = new Date(`${from}T12:00:00Z`); date <= new Date(`${to}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
        const dateKey = date.toISOString().slice(0, 10);
        const isWorkday = ![0, 6].includes(date.getUTCDay());
        const slots = from === to && isWorkday ? Array.from({ length: 40 }, (_, slotIndex) => {
          const startMinutes = 8 * 60 + slotIndex * 15;
          const endMinutes = startMinutes + duration;
          const startTime = `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`;
          const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
          const reason = startMinutes < 13 * 60 && endMinutes > 12 * 60 ? 'break' : endMinutes > 18 * 60 ? 'closed' : null;
          const status = reason === null ? 'available' : 'closed';
          return { startTime, endTime, status, reason };
        }) : [];
        dayRecords.push({ date: dateKey, isOpen: isWorkday, openingTime: '08:00', closingTime: '18:00', status: isWorkday ? 'available' : 'closed', availableSlots: isWorkday ? 32 : 0, totalSlots: isWorkday ? 32 : 0, slots });
      }
      return { data: { timeZone: 'America/Toronto', slotStepMinutes: 15, days: dayRecords } };
    }
    throw new Error(`Unexpected request: ${path}`);
  });
});
afterEach(() => { cleanup(); setCompanySelection(null, null); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

it('shows only opening-hour starts, reflects duration and break blocks, then clears a rejected-time error', async () => {
  const user = userEvent.setup();
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter un rendez-vous' }));
  const appointmentDialog = screen.getByRole('dialog');

  expect(await screen.findByRole('button', { name: '08:00' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '07:45' })).toBeNull();
  expect(screen.queryByRole('button', { name: '18:00' })).toBeNull();
  expect(screen.getByRole('button', { name: '17:00' })).toBeTruthy();

  const timeSlotGroup = screen.getByRole('group', { name: 'Créneaux disponibles et indisponibles' });
  await user.click(screen.getByRole('button', { name: '17:45' }));
  expect(timeSlotGroup.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getAllByText('Le garage est fermé à cette heure.')).toHaveLength(1);

  await user.click(screen.getByRole('button', { name: '12:00' }));
  expect(timeSlotGroup.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getAllByText('Ce créneau chevauche la pause du garage.')).toHaveLength(1);

  await user.click(screen.getByRole('button', { name: '09:00' }));
  expect(screen.queryByText('Ce créneau chevauche la pause du garage.')).toBeNull();
  expect(screen.getByRole('group', { name: 'Créneaux disponibles et indisponibles' }).getAttribute('aria-invalid')).toBe('false');

  const closedSunday = new Date(`${nextWorkday}T12:00:00Z`);
  closedSunday.setUTCDate(closedSunday.getUTCDate() + 1);
  while (closedSunday.getUTCDay() !== 0) closedSunday.setUTCDate(closedSunday.getUTCDate() + 1);
  fireEvent.change(within(appointmentDialog).getByLabelText(/^Date/), { target: { value: closedSunday.toISOString().slice(0, 10) } });
  expect(await screen.findByText('Le garage est fermé ce jour-là. Aucun créneau n’est proposé.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '08:00' })).toBeNull();
});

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
  fireEvent.change(within(dialog).getByLabelText(/^Date/), { target: { value: followingWorkday } });
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Persisted appointment');
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  await screen.findByRole('button', { name: 'Annuler le rendez-vous' });
  expect(getAppointmentSnapshot()[0].description).toBe('Persisted appointment');
  expect(vi.mocked(requestApi).mock.calls.some(([path]) => String(path).startsWith('/api/v1/appointment-availability?'))).toBe(true);
  expect(localStorage.getItem('garagetech.appointments')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Calendrier' }));
  await user.click(screen.getByRole('button', { name: 'Liste' }));
  await user.click(screen.getByRole('button', { name: 'Annuler le rendez-vous' }));
  await screen.findByText('Annulé');
  expect(getAppointmentSnapshot()[0].status).toBe('cancelled');
}, 10000);

it('shows appointment validation errors on every invalid field and clears them when corrected', async () => {
  const user = userEvent.setup();
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter un rendez-vous' }));
  const appointmentDialog = screen.getByRole('dialog');
  await user.click(within(appointmentDialog).getByRole('button', { name: 'Enregistrer' }));
  const clientField = within(appointmentDialog).getByRole('combobox', { name: /Client/ });
  const vehicleField = within(appointmentDialog).getByRole('combobox', { name: /Véhicule/ });
  const serviceField = within(appointmentDialog).getByRole('combobox', { name: /Type de service/ });
  const descriptionField = within(appointmentDialog).getByLabelText(/Description des travaux/);
  expect(clientField.getAttribute('aria-invalid')).toBe('true');
  expect(vehicleField.getAttribute('aria-invalid')).toBe('true');
  expect(serviceField.getAttribute('aria-invalid')).toBe('true');
  expect(descriptionField.getAttribute('aria-invalid')).toBe('true');
  expect(clientField).toBe(document.activeElement);
  await user.click(clientField);
  await user.click(await screen.findByRole('option', { name: 'Ada Test' }));
  expect(clientField.getAttribute('aria-invalid')).toBe('false');
});

it('requires an explicit confirmation before importing browser appointments', async () => {
  const user = userEvent.setup();
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Importer les rendez-vous de ce navigateur' }));
  expect(within(screen.getByRole('dialog')).getByText(/sauvegarde JSON/)).toBeTruthy();
  expect(vi.mocked(requestApi).mock.calls.some(([path]) => String(path).startsWith('/api/v1/appointments/import'))).toBe(false);
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }));
  expect(vi.mocked(requestApi).mock.calls.some(([path]) => String(path).startsWith('/api/v1/appointments/import'))).toBe(false);
});
