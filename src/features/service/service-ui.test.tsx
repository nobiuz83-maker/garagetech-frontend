// @vitest-environment jsdom
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import AppointmentsPage from '../appointments/AppointmentsPage';
import InterventionsPage from '../interventions/InterventionsPage';
import VehicleHistory from '../vehicles/VehicleHistory';
import { getAppointments, getInterventions, saveAppointment } from './service.storage';
vi.mock('@mui/icons-material', () => ({ Add: () => null, Delete: () => null, Edit: () => null }));
beforeEach(async () => {
  vi.stubGlobal('localStorage', createTestStorage());
  await i18n.changeLanguage('fr-CA');
  addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: 'ABC' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function selectOwner(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('combobox', { name: /Client/ }));
  await user.click(await screen.findByRole('option', { name: 'Ada Test' }));
  await user.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
  await user.click(await screen.findByRole('option', { name: /Toyota Yaris/ }));
}
it('creates, edits, cancels and deletes through the appointment UI', async () => {
  const user = userEvent.setup(); render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter un rendez-vous' }));
  const dialog = screen.getByRole('dialog');
  await selectOwner(user, dialog);
  await user.type(within(dialog).getByRole('combobox', { name: /Type de service/ }), 'Oil');
  await user.click(await screen.findByRole('option', { name: "Changement d'huile moteur" }));
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Change filter');
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(getAppointments()[0].description).toBe('Change filter');
  await user.click(await screen.findByRole('button', { name: 'Modifier' }));
  const edit = screen.getByRole('dialog');
  await user.clear(within(edit).getByLabelText(/Description des travaux/));
  await user.type(within(edit).getByLabelText(/Description des travaux/), 'New filter');
  await user.click(within(edit).getByRole('button', { name: 'Enregistrer' }));
  expect(getAppointments()[0].description).toBe('New filter');
  await user.click(await screen.findByRole('button', { name: 'Annuler le rendez-vous' }));
  expect(getAppointments()[0].status).toBe('cancelled');
  await user.click(screen.getByRole('button', { name: 'Supprimer' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
  expect(getAppointments()).toEqual([]);
});
it('creates an intervention, calculates costs and displays vehicle history', async () => {
  const user = userEvent.setup(); const view = render(<InterventionsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter une intervention' }));
  const dialog = screen.getByRole('dialog'); await selectOwner(user, dialog);
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Repair brakes');
  fireEvent.change(within(dialog).getByLabelText('Heures de travail'), { target: { value: '2' } });
  fireEvent.change(within(dialog).getByLabelText('Taux horaire'), { target: { value: '80' } });
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(getInterventions()[0].laborHours).toBe(2);
  view.unmount(); render(<VehicleHistory vehicleId={getVehicles()[0].id} />);
  expect(screen.getByText('Repair brakes')).toBeTruthy();
  expect(screen.getByText(/160/)).toBeTruthy();
});
it('switches calendar views and translates the open UI without reloading', async () => {
  const user = userEvent.setup();
  const vehicle = getVehicles()[0];
  saveAppointment({ clientId: vehicle.clientId, vehicleId: vehicle.id, date: '2026-11-11', startTime: '09:00', endTime: '10:00', serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'User text', address: '', notes: '', status: 'confirmed' });
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Calendrier' }));
  fireEvent.change(screen.getAllByLabelText('Date')[1], { target: { value: '2026-11-11' } });
  await user.click(screen.getByRole('combobox', { name: 'Vue' }));
  await user.click(screen.getByRole('option', { name: 'Jour' }));
  await user.click(screen.getByRole('button', { name: /09:00–10:00/ }));
  expect(within(screen.getByRole('dialog')).getByText('User text', { exact: false })).toBeTruthy();
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
  const { act } = await import('@testing-library/react');
  await act(async () => { await i18n.changeLanguage('en-CA'); });
  expect(await screen.findByRole('button', { name: 'Add appointment' })).toBeTruthy();
  expect(screen.getByRole('combobox', { name: 'View' })).toBeTruthy();
});
