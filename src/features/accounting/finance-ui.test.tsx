// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n, { i18nReady } from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import FinanceWorkspace from './FinanceWorkspace';
import type { FinanceTab } from './finance.tabs';
import { accountingRepository } from './accounting';
import { billBalance } from './finance.service';
beforeEach(async () => { vi.stubGlobal('localStorage', createTestStorage()); await i18nReady; await i18n.changeLanguage('en-CA'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const page = (tab: FinanceTab) => render(<MemoryRouter><FinanceWorkspace tab={tab} /></MemoryRouter>);
it('creates a draft expense from CAD input and posts it through the form', async () => {
 page('expenses');
 fireEvent.change(screen.getByLabelText(/Supplier document number/), { target: { value: 'E-001' } });
 fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: 'Tools receipt' } });
 fireEvent.change(screen.getByLabelText(/Before-tax amount/), { target: { value: '123.45' } });
 fireEvent.submit(screen.getByLabelText(/^Description/).closest('form')!);
 await waitFor(() => expect(accountingRepository.read().bills).toHaveLength(1));
 expect(accountingRepository.read().bills[0].netCents).toBe(12345);
 fireEvent.click(screen.getByRole('button', { name: 'Post bill' }));
 await waitFor(() => expect(accountingRepository.read().bills[0].status).toBe('posted'));
 const state = accountingRepository.read(); expect(billBalance(state, state.bills[0])).toBe(12345);
});
it('renders all finance sections in both languages without missing translation keys', async () => {
 for (const language of ['fr-CA', 'en-CA']) {
   await act(async () => { await i18n.changeLanguage(language); });
   for (const tab of ['overview','revenues','receivables','expenses','supplierInvoices','treasury','taxes','mileage','reports'] as const) {
     const view = page(tab); expect(screen.getByRole('heading', { name: i18n.t(`accounting:${tab}`) })).toBeTruthy();
     expect(document.body.textContent).not.toMatch(/accounting:|classifications\.|taxMetrics\.|agingBuckets\./);
     view.unmount();
   }
 }
});
it('rejects an invalid same-account transfer without persisting a transaction', async () => {
 page('treasury');
 const reference = screen.getByLabelText(/^Unique reference/); const form = reference.closest('form')!;
 fireEvent.change(reference, { target: { value: 'T-1' } });
 fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: 'Test' } });
 fireEvent.change(screen.getByLabelText(/Transfer amount/), { target: { value: '0' } });
 fireEvent.submit(form);
 await waitFor(() => expect(screen.getAllByRole('alert').some(a => a.textContent?.includes('Operation refused'))).toBe(true));
 expect(accountingRepository.read().transfers).toHaveLength(0);
});
it('calculates the selected current tax period from configured filing frequency', async () => {
 page('taxes'); fireEvent.click(screen.getByRole('button', { name: 'Select current filing period' }));
 expect((screen.getByLabelText('Start date') as HTMLInputElement).value).toMatch(/^\d{4}-(01|04|07|10)-01$/);
});
