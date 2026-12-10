// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen,within,act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach,afterEach,it,expect,vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { createTestStorage } from '../../test/storage';
import i18n from '../../app/i18n';
import ProductsPage from '../products/ProductsPage';
import SuppliersPage from '../suppliers/SuppliersPage';
import PurchasesPage from '../purchases/PurchasesPage';
import InventoryPage from './InventoryPage';
import InterventionsPage from '../interventions/InterventionsPage';
import { INVENTORY_KEY } from './inventory.storage';
import { getProducts } from '../products/product.storage';
import { getInventory } from './inventory.storage';
import { stockFor } from './inventory.service';
import { saveSupplier } from '../suppliers/supplier.storage';
const supplierApi = vi.hoisted(() => ({ loadApiSuppliers: vi.fn(), saveApiSupplier: vi.fn() }));
vi.mock('../suppliers/supplier.repository', () => supplierApi);
beforeEach(async()=>{vi.stubGlobal('localStorage',createTestStorage());supplierApi.loadApiSuppliers.mockResolvedValue([]);supplierApi.saveApiSupplier.mockImplementation(async(input, id, version)=>({...input,id:id??crypto.randomUUID(),version:version??1,createdAt:'2026-12-10T18:00:00.000Z',updatedAt:'2026-12-10T18:00:00.000Z'}));await i18n.changeLanguage('fr-CA');});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();});
it('creates and edits products, preserves SKU and prices, and translates the responsive UI',async()=>{
 const user=userEvent.setup();render(<ProductsPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un produit'}));let dialog=screen.getByRole('dialog');
 fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre Test'}});fireEvent.change(within(dialog).getByLabelText('Prix d’achat hors taxes (CAD)'),{target:{value:'12.99'}});fireEvent.change(within(dialog).getByLabelText('Prix de vente hors taxes (CAD)'),{target:{value:'19.99'}});
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getProducts()[0]).toMatchObject({name:'Filtre Test',purchasePriceCents:1299,salePriceCents:1999});
 await user.click((await screen.findAllByRole('button',{name:'Modifier'}))[0]);dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre modifié'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getProducts()[0].sku).toBe('VCT-000001');
 await act(async()=>{await i18n.changeLanguage('en-CA');});expect(await screen.findByRole('button',{name:'Add product'})).toBeTruthy();expect(screen.getAllByText('Filtre modifié').length).toBeGreaterThan(0);
});
it('shows product validation errors on the related field and keeps the editor data intact',async()=>{
 const user=userEvent.setup();render(<ProductsPage/>);await user.click(await screen.findByRole('button',{name:'Ajouter un produit'}));const dialog=screen.getByRole('dialog');
 const nameField=within(dialog).getByLabelText(/Nom/);await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));
 expect(nameField.getAttribute('aria-invalid')).toBe('true');expect(nameField).toBe(document.activeElement);expect(getProducts()).toHaveLength(0);
 await user.type(nameField,'Produit valide');expect(nameField.getAttribute('aria-invalid')).toBe('false');
});
it('shows supplier and line errors before saving an incomplete purchase order',async()=>{
 const user=userEvent.setup();render(<PurchasesPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un bon de commande'}));const dialog=screen.getByRole('dialog');
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));
 const supplierField=within(dialog).getByRole('combobox',{name:/Fournisseur/});const addLineButton=within(dialog).getByRole('button',{name:'Ajouter une ligne'});
 expect(supplierField.getAttribute('aria-invalid')).toBe('true');expect(addLineButton.getAttribute('aria-invalid')).toBe('true');expect(supplierField).toBe(document.activeElement);
 expect(getInventory().orders).toHaveLength(0);
});
it('shows an inventory location error at its field and clears it after entry',async()=>{
 const user=userEvent.setup();render(<InventoryPage initialTab={3}/>);await user.click(screen.getByRole('button',{name:'Ajouter un emplacement'}));const dialog=screen.getByRole('dialog');const locationName=within(dialog).getByLabelText(/Nom/);
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(locationName.getAttribute('aria-invalid')).toBe('true');expect(locationName).toBe(document.activeElement);
 await user.type(locationName,'Entrepôt');expect(locationName.getAttribute('aria-invalid')).toBe('false');
});
it('creates a supplier and a purchase order, then receives goods with confirmation without stock on order creation',async()=>{
 const user=userEvent.setup();let view=render(<SuppliersPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un fournisseur'}));let dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom commercial/),{target:{value:'Fournisseur Test'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(supplierApi.saveApiSupplier).toHaveBeenCalledOnce();view.unmount();
 saveSupplier({tradeName:'Fournisseur Test',legalName:'',accountNumber:'',contact:'',phone:'',email:'',website:'',paymentTerms:'',currency:'CAD',notes:'',active:true});
 view=render(<ProductsPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un produit'}));dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre Test'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));view.unmount();
 render(<PurchasesPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un bon de commande'}));dialog=screen.getByRole('dialog');await user.click(within(dialog).getByRole('combobox',{name:'Fournisseur'}));await user.click(screen.getByRole('option',{name:'Fournisseur Test'}));await user.click(within(dialog).getByRole('button',{name:'Ajouter une ligne'}));await user.click(within(dialog).getByRole('combobox',{name:'Produit'}));await user.click(screen.getByRole('option',{name:/Filtre Test/}));await user.clear(within(dialog).getByLabelText(/Quantité/));await user.type(within(dialog).getByLabelText(/Quantité/),'2.5');await user.click(within(dialog).getByRole('combobox',{name:'Statut'}));await user.click(screen.getByRole('option',{name:'Commandé'}));await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getInventory().orders).toHaveLength(1);expect(stockFor(getProducts()[0].id).physicalUnits).toBe(0);
 await user.click((await screen.findAllByRole('button',{name:'Recevoir les marchandises'}))[0]);dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/Référence du document/),{target:{value:'REC-UI-1'}});await user.click(within(dialog).getByRole('button',{name:'Recevoir les marchandises'}));const confirmation=screen.getByRole('dialog',{name:'Confirmer l’opération'});await user.click(within(confirmation).getByRole('button',{name:'Confirmer'}));expect(stockFor(getProducts()[0].id).physicalUnits).toBe(2500);expect(getInventory().orders[0].status).toBe('received');
});
it('shows all supplier field validation errors and clears each error after correction',async()=>{
 const user=userEvent.setup();render(<SuppliersPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un fournisseur'}));const dialog=screen.getByRole('dialog');
 const tradeName=within(dialog).getByLabelText(/Nom commercial/);const email=within(dialog).getByLabelText(/Courriel/);fireEvent.change(email,{target:{value:'invalid'}});
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));
 expect(tradeName.getAttribute('aria-invalid')).toBe('true');expect(email.getAttribute('aria-invalid')).toBe('true');expect(tradeName).toBe(document.activeElement);expect(supplierApi.saveApiSupplier).not.toHaveBeenCalled();
 await user.type(tradeName,'Fournisseur test');await user.clear(email);await user.type(email,'supplier@example.com');expect(email.getAttribute('aria-invalid')).toBe('false');
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(supplierApi.saveApiSupplier).toHaveBeenCalledOnce();
});
it('renders inventory reports and backup controls in both languages',async()=>{
 const user=userEvent.setup();render(<InventoryPage/>);await user.click(screen.getByRole('tab',{name:'Rapports'}));expect(screen.getByRole('button',{name:'Exporter en CSV'})).toBeTruthy();await user.click(screen.getByRole('tab',{name:'Sauvegarde'}));expect(screen.getByRole('button',{name:'Exporter la sauvegarde JSON'})).toBeTruthy();await act(async()=>{await i18n.changeLanguage('en-CA');});expect(screen.getByRole('button',{name:'Export JSON backup'})).toBeTruthy();expect(screen.getByRole('tab',{name:'Movement history'})).toBeTruthy();
});

it('reports a corrupt inventory without replacing data or crashing product and intervention screens',()=>{
 localStorage.setItem(INVENTORY_KEY,'{broken');
 const view=render(<ProductsPage/>);expect(screen.getAllByRole('alert').some(alert=>alert.textContent?.includes('Impossible de lire'))).toBe(true);view.unmount();
 render(<MemoryRouter><InterventionsPage/></MemoryRouter>);expect(screen.getAllByRole('alert').some(alert=>alert.textContent?.includes('Impossible de lire'))).toBe(true);
 expect(localStorage.getItem(INVENTORY_KEY)).toBe('{broken');
});
