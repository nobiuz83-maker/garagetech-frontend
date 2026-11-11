// @vitest-environment jsdom
import { useState } from 'react';
import { act,cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach,afterEach,it,expect,vi } from 'vitest';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import SettingsPage from './SettingsPage';
import { defaultSettings,saveSettings,getSettings,SETTINGS_KEY,getServicePricing } from './settings.storage';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress } from '../addresses/address.utils';
import type { Address } from '../addresses/address.types';
import { addressProvider } from '../addresses/geoapify.service';
beforeEach(async()=>{vi.stubGlobal('localStorage',createTestStorage());await i18n.changeLanguage('fr-CA');});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
function seed(){const s=defaultSettings();s.garage.legalName='Ada Test';saveSettings(s);return s;}
it('waits for blur, attaches accessible field errors and corrects them immediately in the active language',async()=>{
 const user=userEvent.setup();seed();render(<SettingsPage/>);const neq=screen.getByLabelText('NEQ');
 fireEvent.change(neq,{target:{value:'123'}});expect(neq.getAttribute('aria-invalid')).toBe('false');
 fireEvent.blur(neq);expect(neq.getAttribute('aria-invalid')).toBe('true');const described=neq.getAttribute('aria-describedby')!;expect(document.getElementById(described)?.textContent).toContain('10 chiffres');
 await act(async()=>{await i18n.changeLanguage('en-CA');});expect(document.getElementById(described)?.textContent).toContain('10 digits');
 fireEvent.change(neq,{target:{value:'1234567890'}});expect(neq.getAttribute('aria-invalid')).toBe('false');
 await user.click(screen.getByRole('button',{name:'Save settings'}));expect(getSettings().garage.neq).toBe('1234567890');
});
it('validates all tabs, avoids partial writes and focuses errors across tabs from the summary',async()=>{
 const user=userEvent.setup();const s=seed();const original=localStorage.getItem(SETTINGS_KEY);render(<SettingsPage/>);
 fireEvent.change(screen.getByLabelText(/Nom légal/),{target:{value:''}});
 await user.click(screen.getByRole('tab',{name:'Rendez-vous'}));fireEvent.change(screen.getByLabelText('Heure de fermeture'),{target:{value:'07:00'}});
 await user.click(screen.getByRole('button',{name:'Enregistrer les paramètres'}));
 await waitFor(()=>expect(document.activeElement?.id).toBe('setting-garage-legalName'));
 expect(screen.getByRole('tab',{name:'Informations du garage'}).getAttribute('aria-selected')).toBe('true');
 const summary=screen.getAllByRole('alert').find(el=>el.textContent?.includes('Erreurs détectées'))!;
 await user.click(within(summary).getByRole('button',{name:/Heure de fermeture/}));await waitFor(()=>expect(document.activeElement?.id).toBe('setting-appointments-closingTime'));
 expect(localStorage.getItem(SETTINGS_KEY)).toBe(original);expect(getSettings()).toEqual(s);
});
it('requires independent tax accounts, normalizes input and stores optional effective dates without applying taxes',async()=>{
 const user=userEvent.setup();seed();render(<SettingsPage/>);await user.click(screen.getByRole('tab',{name:'Taxes'}));
 await user.click(screen.getByRole('switch',{name:'Entreprise inscrite à la TPS'}));await user.click(screen.getByRole('button',{name:'Enregistrer les paramètres'}));
 await waitFor(()=>expect(document.activeElement?.id).toBe('setting-garage-gstNumber'));expect(screen.getByLabelText(/Numéro TPS/).getAttribute('aria-invalid')).toBe('true');
 fireEvent.change(screen.getByLabelText(/Numéro TPS/),{target:{value:'123456789 rt 0001'}});fireEvent.change(screen.getByLabelText('Date d’entrée en vigueur de l’inscription TPS/TVH'),{target:{value:'2026-11-11'}});
 fireEvent.change(screen.getByLabelText('Taux de TVQ (%)'),{target:{value:'9,975'}});
 await user.click(screen.getByRole('button',{name:'Enregistrer les paramètres'}));expect(getSettings().garage.gstNumber).toBe('123456789RT0001');expect(getSettings().taxes.gst.registrationEffectiveDate).toBe('2026-11-11');expect(getSettings().taxes.qst.registered).toBe(false);expect(getSettings().taxes.qst.ratePercent).toBe(9.975);
});
it('keeps existing invalid values editable without showing premature errors or writing migrations',()=>{
 const s=defaultSettings();s.garage.neq='old-invalid';s.garage.email='invalid-old-email';const raw=JSON.stringify(s);localStorage.setItem(SETTINGS_KEY,raw);render(<SettingsPage/>);
 const email=screen.getByLabelText('Courriel');expect((email as HTMLInputElement).value).toBe('invalid-old-email');expect(email.getAttribute('aria-invalid')).toBe('false');expect(localStorage.getItem(SETTINGS_KEY)).toBe(raw);
 fireEvent.blur(email);expect(email.getAttribute('aria-invalid')).toBe('true');fireEvent.change(email,{target:{value:'new@example.ca'}});expect(email.getAttribute('aria-invalid')).toBe('false');expect(localStorage.getItem(SETTINGS_KEY)).toBe(raw);
});
it('accepts French monetary input and validates negative fees after blur',async()=>{
 const user=userEvent.setup();seed();render(<SettingsPage/>);await user.click(screen.getByRole('tab',{name:'Tarification'}));const fee=screen.getByLabelText('Frais de déplacement (CAD)');
 fireEvent.change(fee,{target:{value:'-12,50'}});expect(fee.getAttribute('aria-invalid')).toBe('false');fireEvent.blur(fee);expect(fee.getAttribute('aria-invalid')).toBe('true');
 fireEvent.change(fee,{target:{value:'125,50'}});expect(fee.getAttribute('aria-invalid')).toBe('false');await user.click(screen.getByRole('button',{name:'Enregistrer les paramètres'}));expect(getSettings().pricingAdjustments?.travelFeeCents).toBe(12550);
});
it('asks before replacing an approved address and restores it when replacement is cancelled',async()=>{
 const original:Address={...emptyAddress('123 Rue Test, Shawinigan'),houseNumber:'123',street:'Rue Test',city:'Shawinigan',country:'Canada',countryCode:'CA',province:'Québec',provinceCode:'QC',postalCode:'G9N 1A1',source:'geoapify',latitude:46.57,longitude:-72.75};
 const candidate={...original,formatted:'456 Rue Nouvelle, Shawinigan',houseNumber:'456',street:'Rue Nouvelle',latitude:46.58};
 vi.spyOn(addressProvider,'search').mockResolvedValue([{id:'new',label:candidate.formatted,address:candidate}]);
 function Harness(){const[value,onChange]=useState(original);return <><AddressFields confirmReplacement value={value} onChange={onChange}/><output data-testid="address">{JSON.stringify(value)}</output></>;}
 const user=userEvent.setup();render(<Harness/>);const input=screen.getByRole('combobox',{name:'Rechercher une adresse'});await user.clear(input);await user.type(input,'456');await user.click(await screen.findByRole('option',{name:candidate.formatted}));
 const dialog=screen.getByRole('dialog',{name:'Remplacer l’adresse validée ?'});await user.click(within(dialog).getByRole('button',{name:'Conserver l’adresse'}));expect(JSON.parse(screen.getByTestId('address').textContent!)).toEqual(original);
});

it('validates service pricing after blur and focuses the invalid service field on save',async()=>{
 const user=userEvent.setup();seed();render(<SettingsPage/>);await user.click(screen.getByRole('tab',{name:'Tarification'}));
 await user.type(screen.getByRole('combobox',{name:/Type de service/}),'Engine oil change');await user.click(await screen.findByRole('option',{name:"Changement d'huile moteur"}));
 const rate=screen.getByLabelText('Tarif horaire du service (CAD/h)');fireEvent.change(rate,{target:{value:'abc'}});expect(rate.getAttribute('aria-invalid')).toBe('false');fireEvent.blur(rate);expect(rate.getAttribute('aria-invalid')).toBe('true');
 await user.click(screen.getByRole('button',{name:'Enregistrer le tarif du service'}));await waitFor(()=>expect(document.activeElement).toBe(rate));
 fireEvent.change(rate,{target:{value:'125,50'}});await user.click(screen.getByRole('button',{name:'Enregistrer le tarif du service'}));expect(getServicePricing('ENGINE_OIL_CHANGE').hourlyRateCents).toBe(12550);
});

it('shows field errors and focuses the first invalid service name in catalog settings',async()=>{
 const user=userEvent.setup();seed();render(<SettingsPage/>);await user.click(screen.getByRole('tab',{name:'Catalogue des services'}));await user.click(screen.getByRole('button',{name:'Ajouter un nouveau service'}));
 const dialog=screen.getByRole('dialog');const french=within(dialog).getByLabelText('Nom français');expect(french.getAttribute('aria-invalid')).toBe('false');
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));await waitFor(()=>expect(document.activeElement).toBe(french));expect(french.getAttribute('aria-invalid')).toBe('true');
 fireEvent.change(french,{target:{value:'Service spécial vérifié'}});expect(french.getAttribute('aria-invalid')).toBe('false');
});
