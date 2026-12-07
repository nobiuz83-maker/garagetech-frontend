// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import ServerBillingPage from './ServerBillingPage';
import { setCompanySelection } from '../companies/companySelection';

const fixtures = vi.hoisted(() => ({
  invoice: {
    id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
    number: 7, subtotalCents: 10000, gstCents: 500, qstCents: 998, totalCents: 11498,
    issuedAt: '2026-11-17 12:00:00', paidCents: 0, balanceCents: 11498, payments: [],
    snapshot: { schemaVersion: 1, gstRate: 5000, qstRate: 9975, document: {
      sellerName: 'Garage', customerName: 'Ada Test', vehicleDescription: '2024 Honda Civic',
      intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Inspection', laborHours: '1.0000', laborRateCents: 10000 },
    } },
  },
  getInvoice: vi.fn(), downloadPdf: vi.fn(), issueInvoice: vi.fn(), recordPayment: vi.fn(),
  previewInvoice: vi.fn(), buildPdf: vi.fn(),
  loadInterventions: vi.fn(),
}));

vi.mock('react-i18next', async (importOriginal) => ({ ...await importOriginal<typeof import('react-i18next')>(), useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'en-CA' } }) }));
vi.mock('../interventions/intervention.repository', () => ({ loadApiInterventions: fixtures.loadInterventions.mockImplementation(async () => [{
  id: fixtures.invoice.interventionId, clientId: 'client', vehicleId: 'vehicle', startDate: '2026-11-17', description: 'Inspection',
}]) }));
vi.mock('../clients/client.storage', () => ({ getClients: () => [{ id: 'client', firstName: 'Ada', lastName: 'Test' }] }));
vi.mock('../clients/client.repository', () => ({ refreshClientVehicleSnapshot: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../vehicles/vehicle.storage', () => ({ getVehicles: () => [{ id: 'vehicle', clientId: 'client', year: 2024, make: 'Honda', model: 'Civic' }] }));
vi.mock('../settings/settings.storage', () => ({ getSettings: () => ({ garage: { tradeName: 'Garage', gstNumber: 'TEST-GST', qstNumber: 'TEST-QST' }, taxes: { gst: { registered: true, ratePercent: 5 }, qst: { registered: true, ratePercent: 9.975 } } }) }));
vi.mock('../settings/companySettings.repository', () => ({ loadCompanySettings: vi.fn().mockResolvedValue({
  version: 1, tradeName: 'Garage', legalName: null, street: '1 Test Street', city: 'Québec', province: null,
  postalCode: null, country: 'Canada', phone: null, email: null, gstRegistered: true,
  qstRegistered: true, gstNumber: 'TEST-GST', qstNumber: 'TEST-QST', gstRate: 5000, qstRate: 9975,
  taxEffectiveDate: null, defaultPaymentTerms: null, defaultLanguage: 'en-CA',
}) }));
vi.mock('./billing.repository', () => ({ listServerInvoices: vi.fn().mockResolvedValue([fixtures.invoice]), getServerInvoice: fixtures.getInvoice,
  issueServerInvoice: fixtures.issueInvoice, previewServerInvoice: fixtures.previewInvoice, recordServerPayment: fixtures.recordPayment }));
vi.mock('./commercial.pdf', () => ({ downloadServerInvoicePdf: fixtures.downloadPdf, buildServerInvoicePdf: fixtures.buildPdf }));

afterEach(() => { cleanup(); setCompanySelection(null, null); vi.clearAllMocks(); });

function renderBillingPage(kind: 'invoice' | 'payments') {
  return render(<MemoryRouter><ServerBillingPage kind={kind} /></MemoryRouter>);
}

function InterventionRouteProbe() {
  const { interventionId } = useParams<{ interventionId: string }>();
  return <span>Editing {interventionId}</span>;
}

it('opens the selected intervention edit route without issuing an invoice', async () => {
  fixtures.previewInvoice.mockResolvedValue({ ...fixtures.invoice, previewHash: 'a'.repeat(64) });
  fixtures.buildPdf.mockResolvedValue({ output: () => new Blob(['%PDF-']) });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: () => 'blob:invoice-test', revokeObjectURL: vi.fn() }));
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/invoices']}><Routes>
    <Route path="/invoices" element={<ServerBillingPage kind="invoice" />} />
    <Route path="/interventions/:interventionId/edit" element={<InterventionRouteProbe />} />
  </Routes></MemoryRouter>);
  await user.click(await screen.findByRole('combobox', { name: 'interventionId' }));
  await user.click(await screen.findByRole('option', { name: /Inspection/ }));
  await user.click(screen.getByRole('button', { name: 'preview' }));
  const draftDialog = await screen.findByRole('dialog', { name: 'pdf.draftTitle' });
  await user.click(within(draftDialog).getByRole('button', { name: 'returnToIntervention' }));
  expect(await screen.findByText(`Editing ${fixtures.invoice.interventionId}`)).toBeTruthy();
  expect(fixtures.issueInvoice).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('restores the intervention by UUID after returning to invoices', async () => {
  render(<MemoryRouter initialEntries={[`/invoices?interventionId=${fixtures.invoice.interventionId}`]}>
    <ServerBillingPage kind="invoice" />
  </MemoryRouter>);
  const selectedIntervention = await screen.findByRole('combobox', { name: 'interventionId' });
  expect(selectedIntervention.textContent).toContain('Inspection');
});

it('reloads the selected intervention from the server after returning from editing', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/invoices?interventionId=' + fixtures.invoice.interventionId]}><Routes>
    <Route path="/invoices" element={<ServerBillingPage kind="invoice" />} />
    <Route path="/interventions/:interventionId/edit" element={<InterventionRouteProbe />} />
  </Routes></MemoryRouter>);
  const loadedIntervention = {
    id: fixtures.invoice.interventionId, clientId: 'client', vehicleId: 'vehicle', startDate: '2026-11-17', description: 'Corrected inspection',
  };
  fixtures.loadInterventions
    .mockResolvedValueOnce([{ ...loadedIntervention, description: 'Inspection' }])
    .mockResolvedValueOnce([loadedIntervention]);
  const selectedIntervention = await screen.findByRole('combobox', { name: 'interventionId' });
  await user.click(selectedIntervention);
  await user.click(await screen.findByRole('option', { name: /Inspection/ }));
  await user.click(screen.getByRole('button', { name: 'preview' }));
  const draftDialog = await screen.findByRole('dialog', { name: 'pdf.draftTitle' });
  await user.click(within(draftDialog).getByRole('button', { name: 'returnToIntervention' }));
  expect(await screen.findByText(`Editing ${fixtures.invoice.interventionId}`)).toBeTruthy();
});

it('reads the issued invoice from the server before downloading its PDF', async () => {
  fixtures.getInvoice.mockResolvedValue(fixtures.invoice);
  const user = userEvent.setup();
  renderBillingPage('invoice');
  await user.click(await screen.findByRole('combobox', { name: 'invoice' }));
  await user.click(await screen.findByRole('option', { name: /Ada Test/ }));
  await screen.findByText(/2024 Honda Civic/);
  await user.click(screen.getByRole('button', { name: 'downloadPdf' }));
  expect(fixtures.getInvoice).toHaveBeenCalledTimes(2);
  expect(fixtures.downloadPdf).toHaveBeenCalledWith(fixtures.invoice, 'en-CA');
});

it('previews without issuing, then requires confirmation before creating an invoice', async () => {
  setCompanySelection('synthetic-user', '6222aa0e-3923-43ac-942d-d87eea76a2d7');
  fixtures.issueInvoice.mockResolvedValue(undefined);
  fixtures.getInvoice.mockResolvedValue(fixtures.invoice);
  fixtures.previewInvoice.mockResolvedValue({ ...fixtures.invoice, previewHash: 'a'.repeat(64) });
  fixtures.buildPdf.mockResolvedValue({ output: () => new Blob(['%PDF-']) });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: () => 'blob:invoice-test', revokeObjectURL: vi.fn() }));
  const user = userEvent.setup();
  renderBillingPage('invoice');
  await user.click(await screen.findByRole('combobox', { name: 'interventionId' }));
  await user.click(await screen.findByRole('option', { name: /Inspection/ }));
  await user.type(screen.getByRole('textbox', { name: 'terms' }), 'Due on receipt');
  await user.click(screen.getByRole('button', { name: 'preview' }));
  expect(fixtures.issueInvoice).not.toHaveBeenCalled();
  await screen.findByRole('dialog', { name: 'pdf.draftTitle' });
  await user.click(within(await screen.findByRole('dialog', { name: 'pdf.draftTitle' })).getByRole('button', { name: 'issue' }));
  await screen.findByText('confirmIssue');
  expect(fixtures.issueInvoice).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'confirm' }));
  expect(fixtures.issueInvoice).toHaveBeenCalledWith(expect.objectContaining({
    interventionId: fixtures.invoice.interventionId, gstRate: 5000, qstRate: 9975,
    customerName: 'Ada Test', vehicleDescription: '2024 Honda Civic',
    previewHash: 'a'.repeat(64),
  }), expect.any(String));
  await screen.findByText(/2024 Honda Civic/);
  vi.unstubAllGlobals();
});

it('opens a draft without payment terms and clearly blocks issuance until they are supplied', async () => {
  fixtures.previewInvoice.mockResolvedValue({ ...fixtures.invoice, previewHash: 'c'.repeat(64) });
  fixtures.buildPdf.mockResolvedValue({ output: () => new Blob(['%PDF-']) });
  vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:invoice-test', revokeObjectURL: vi.fn() });
  const user = userEvent.setup();
  renderBillingPage('invoice');
  await user.click(await screen.findByRole('combobox', { name: 'interventionId' }));
  await user.click(await screen.findByRole('option', { name: /Inspection/ }));
  await user.click(screen.getByRole('button', { name: 'preview' }));

  const draftDialog = await screen.findByRole('dialog', { name: 'pdf.draftTitle' });
  expect(within(draftDialog).getByText('missingPaymentTerms')).toBeTruthy();
  expect(within(draftDialog).getByRole('button', { name: 'issue' }).hasAttribute('disabled')).toBe(true);
  expect(fixtures.previewInvoice).toHaveBeenCalledWith(expect.objectContaining({ details: expect.objectContaining({ paymentTerms: null }) }));
  expect(fixtures.issueInvoice).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('requires a new review when the server preview changes before confirmation', async () => {
  fixtures.previewInvoice
    .mockResolvedValueOnce({ ...fixtures.invoice, previewHash: 'a'.repeat(64) })
    .mockResolvedValueOnce({ ...fixtures.invoice, totalCents: 12000, previewHash: 'b'.repeat(64) });
  fixtures.buildPdf.mockResolvedValue({ output: () => new Blob(['%PDF-']) });
  vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:invoice-test', revokeObjectURL: vi.fn() });
  const user = userEvent.setup();
  renderBillingPage('invoice');
  await user.click(await screen.findByRole('combobox', { name: 'interventionId' }));
  await user.click(await screen.findByRole('option', { name: /Inspection/ }));
  await user.type(screen.getByRole('textbox', { name: 'terms' }), 'Due on receipt');
  await user.click(screen.getByRole('button', { name: 'preview' }));
  await user.click(within(await screen.findByRole('dialog', { name: 'pdf.draftTitle' })).getByRole('button', { name: 'issue' }));
  await screen.findByText(/previewChanged/);
  expect(screen.queryByText('confirmIssue')).toBeNull();
  expect(fixtures.issueInvoice).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('submits a partial payment in integer cents for the selected invoice', async () => {
  setCompanySelection('synthetic-user', '6222aa0e-3923-43ac-942d-d87eea76a2d7');
  fixtures.getInvoice.mockResolvedValue(fixtures.invoice);
  fixtures.recordPayment.mockResolvedValue(undefined);
  const user = userEvent.setup();
  renderBillingPage('payments');
  await user.click(await screen.findByRole('combobox', { name: 'invoice' }));
  await user.click(await screen.findByRole('option', { name: /Ada Test/ }));
  await user.type(await screen.findByRole('textbox', { name: 'total' }), '50.00');
  await user.click(screen.getByRole('button', { name: 'payment' }));
  expect(fixtures.recordPayment).toHaveBeenCalledWith(fixtures.invoice.id, expect.any(String), 5000, 'cash', expect.any(String));
});
