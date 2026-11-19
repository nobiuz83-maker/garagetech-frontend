// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, act } from '@testing-library/react';
import { createTestStorage } from '../../test/storage';
import i18n, { i18nReady } from '../../app/i18n';
import AccountingPage from './AccountingPage';
import en from '../../app/i18n/locales/en-CA/accounting.json';
import fr from '../../app/i18n/locales/fr-CA/accounting.json';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('renders the journal and immediately switches language', async () => {
 vi.stubGlobal('localStorage', createTestStorage()); await i18nReady;
 await i18n.changeLanguage('fr-CA'); render(<AccountingPage />);
 expect(screen.getByRole('heading', { name: 'Comptabilité' })).toBeTruthy();
 await act(async () => { await i18n.changeLanguage('en-CA'); });
 expect(screen.getByRole('heading', { name: 'Accounting' })).toBeTruthy();
 expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
 expect(Object.keys(en.accounts).sort()).toEqual(Object.keys(fr.accounts).sort());
});
