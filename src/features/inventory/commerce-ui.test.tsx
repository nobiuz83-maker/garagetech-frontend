// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen,within,act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach,afterEach,it,expect,vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import i18n from '../../app/i18n';
import ProductsPage from '../products/ProductsPage';
import SuppliersPage from '../suppliers/SuppliersPage';
import PurchasesPage from '../purchases/PurchasesPage';
import InventoryPage from './InventoryPage';
import InterventionsPage from '../interventions/InterventionsPage';
import { INVENTORY_KEY } from './inventory.storage';
import { getProducts } from '../products/product.storage';
import { getSuppliers } from '../suppliers/supplier.storage';
import { getInventory } from './inventory.storage';
import { stockFor } from './inventory.service';
beforeEach(async()=>{vi.stubGlobal('localStorage',createTestStorage());await i18n.changeLanguage('fr-CA');});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('creates and edits products, preserves SKU and prices, and translates the responsive UI',async()=>{
 const user=userEvent.setup();render(<ProductsPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un produit'}));let dialog=screen.getByRole('dialog');
 fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre Test'}});fireEvent.change(within(dialog).getByLabelText('Prix d’achat hors taxes (CAD)'),{target:{value:'12.99'}});fireEvent.change(within(dialog).getByLabelText('Prix de vente hors taxes (CAD)'),{target:{value:'19.99'}});
 await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getProducts()[0]).toMatchObject({name:'Filtre Test',purchasePriceCents:1299,salePriceCents:1999});
 await user.click((await screen.findAllByRole('button',{name:'Modifier'}))[0]);dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre modifié'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getProducts()[0].sku).toBe('VCT-000001');
 await act(async()=>{await i18n.changeLanguage('en-CA');});expect(await screen.findByRole('button',{name:'Add product'})).toBeTruthy();expect(screen.getAllByText('Filtre modifié').length).toBeGreaterThan(0);
});
it('creates a supplier and a purchase order, then receives goods with confirmation without stock on order creation',async()=>{
 const user=userEvent.setup();let view=render(<SuppliersPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un fournisseur'}));let dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom commercial/),{target:{value:'Fournisseur Test'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getSuppliers()).toHaveLength(1);view.unmount();
 view=render(<ProductsPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un produit'}));dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText(/^Nom/),{target:{value:'Filtre Test'}});await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));view.unmount();
 render(<PurchasesPage/>);await user.click(screen.getByRole('button',{name:'Ajouter un bon de commande'}));dialog=screen.getByRole('dialog');await user.click(within(dialog).getByRole('combobox',{name:'Fournisseur'}));await user.click(screen.getByRole('option',{name:'Fournisseur Test'}));await user.click(within(dialog).getByRole('button',{name:'Ajouter une ligne'}));await user.click(within(dialog).getByRole('combobox',{name:'Produit'}));await user.click(screen.getByRole('option',{name:/Filtre Test/}));await user.clear(within(dialog).getByLabelText('Quantité'));await user.type(within(dialog).getByLabelText('Quantité'),'2.5');await user.click(within(dialog).getByRole('combobox',{name:'Statut'}));await user.click(screen.getByRole('option',{name:'Commandé'}));await user.click(within(dialog).getByRole('button',{name:'Enregistrer'}));expect(getInventory().orders).toHaveLength(1);expect(stockFor(getProducts()[0].id).physicalUnits).toBe(0);
 await user.click((await screen.findAllByRole('button',{name:'Recevoir les marchandises'}))[0]);dialog=screen.getByRole('dialog');fireEvent.change(within(dialog).getByLabelText('Référence du document'),{target:{value:'REC-UI-1'}});await user.click(within(dialog).getByRole('button',{name:'Recevoir les marchandises'}));const confirmation=screen.getByRole('dialog',{name:'Confirmer l’opération'});await user.click(within(confirmation).getByRole('button',{name:'Confirmer'}));expect(stockFor(getProducts()[0].id).physicalUnits).toBe(2500);expect(getInventory().orders[0].status).toBe('received');
});
it('renders inventory reports and backup controls in both languages',async()=>{
 const user=userEvent.setup();render(<InventoryPage/>);await user.click(screen.getByRole('tab',{name:'Rapports'}));expect(screen.getByRole('button',{name:'Exporter en CSV'})).toBeTruthy();await user.click(screen.getByRole('tab',{name:'Sauvegarde'}));expect(screen.getByRole('button',{name:'Exporter la sauvegarde JSON'})).toBeTruthy();await act(async()=>{await i18n.changeLanguage('en-CA');});expect(screen.getByRole('button',{name:'Export JSON backup'})).toBeTruthy();expect(screen.getByRole('tab',{name:'Movement history'})).toBeTruthy();
});

it('reports a corrupt inventory without replacing data or crashing product and intervention screens',()=>{
 localStorage.setItem(INVENTORY_KEY,'{broken');
 const view=render(<ProductsPage/>);expect(screen.getAllByRole('alert').some(alert=>alert.textContent?.includes('Impossible de lire'))).toBe(true);view.unmount();
 render(<InterventionsPage/>);expect(screen.getAllByRole('alert').some(alert=>alert.textContent?.includes('Impossible de lire'))).toBe(true);
 expect(localStorage.getItem(INVENTORY_KEY)).toBe('{broken');
});
