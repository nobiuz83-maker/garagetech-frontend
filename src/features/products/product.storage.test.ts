// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { generateProductSku, getProductCategories, getProducts, PRODUCTS_KEY, saveProduct, saveProductCategory, setProductActive } from './product.storage';
import { productCompatibility } from './product.compatibility';
import type { ProductCompatibility, ProductInput } from './product.types';
function input(): ProductInput {
  return {
    sku: generateProductSku(), name: 'Filtre', description: '', categoryId: getProductCategories().find(c => c.code === 'ENGINE')!.id,
    subcategoryId: '', brand: '', manufacturerPartNumber: '', oemReference: '', alternativeReferences: [], barcode: '', primarySupplierId: '',
    unit: 'unit', kind: 'stocked', purchasePriceCents: 1299, salePriceCents: 1999, currency: 'CAD', minimumQuantity: 2,
    location: '', photo: '', notes: '', active: true,
    locksmith: { transponderType: '', radioFrequency: '', bladeType: '', fccId: '', icReference: '', buttonCount: null, remoteType: '', manufacturerCompatibility: '', compatibleYears: '', xhorseReference: '', autelReference: '' },
    compatibilities: [],
  };
}
function compatibility(changes: Partial<ProductCompatibility> = {}): ProductCompatibility {
  return { id: crypto.randomUUID(), make: 'Volkswagen', model: 'Golf', generation: '', yearFrom: 2015, yearTo: 2020, engine: '', notes: '', source: 'Manufacturer reference supplied by user', verified: true, ...changes };
}
beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('product catalog foundation', () => {
  it('contains bilingual automotive and locksmith categories with stable unique UUIDs', () => {
    const categories = getProductCategories();
    expect(categories).toHaveLength(77);
    expect(new Set(categories.map(category => category.id)).size).toBe(categories.length);
    expect(categories.filter(category => category.parentId === null)).toHaveLength(9);
    expect(categories.filter(category => category.parentId === categories.find(c => c.code === 'LOCKSMITH')!.id)).toHaveLength(12);
    expect(categories.every(category => category.nameFr && category.nameEn)).toBe(true);
    expect(getProductCategories()).toEqual(categories);
  });
  it('creates, edits and deactivates without deleting products or changing identities', () => {
    const original = saveProduct(input());
    expect(original.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(generateProductSku()).toBe('VCT-000002');
    const changed = saveProduct({ ...original, name: 'Updated filter' }, original.id);
    expect(changed.createdAt).toBe(original.createdAt);
    expect(getProducts()).toEqual([changed]);
    setProductActive(original.id, false);
    expect(getProducts()[0].active).toBe(false);
    expect(getProducts()[0].purchasePriceCents).toBe(1299);
    expect(getProducts()).toHaveLength(1);
  });
  it('rejects case-insensitive duplicate SKUs and invalid prices or category relationships', () => {
    const original = saveProduct(input());
    expect(() => saveProduct({ ...input(), sku: original.sku.toLowerCase() })).toThrow('skuDuplicate');
    expect(() => saveProduct({ ...input(), purchasePriceCents: 1.5 })).toThrow('productInvalid');
    expect(() => saveProduct({ ...input(), salePriceCents: -1 })).toThrow('productInvalid');
    expect(() => saveProduct({ ...input(), minimumQuantity: Infinity })).toThrow('productInvalid');
    const wrong = getProductCategories().find(c => c.code === 'BRAKES_PADS')!;
    expect(() => saveProduct({ ...input(), subcategoryId: wrong.id })).toThrow('categoryInvalid');
  });
  it('does not require OEM references or fabricate compatibility for universal locksmith products', () => {
    const product = saveProduct({ ...input(), name: 'Universal key', categoryId: getProductCategories().find(c => c.code === 'LOCKSMITH')!.id });
    expect(product.oemReference).toBe('');
    expect(product.compatibilities).toEqual([]);
    expect(productCompatibility(product, { make: 'Volkswagen', model: 'Golf', year: 2018 })).toBe('unverified');
  });
  it('requires a source for verified compatibility and checks year ranges', () => {
    expect(() => saveProduct({ ...input(), compatibilities: [compatibility({ source: '' })] })).toThrow('productInvalid');
    expect(() => saveProduct({ ...input(), compatibilities: [compatibility({ yearFrom: 2021, yearTo: 2015 })] })).toThrow('productInvalid');
    const product = saveProduct({ ...input(), compatibilities: [compatibility()] });
    expect(productCompatibility(product, { make: 'volkswagen', model: 'GOLF', year: 2018 })).toBe('verified');
    expect(productCompatibility(product, { make: 'Volkswagen', model: 'Golf', year: 2024 })).toBe('noMatch');
    expect(productCompatibility({ compatibilities: [compatibility({ engine: '2.0 TDI' })] }, { make: 'Volkswagen', model: 'Golf', year: 2018 })).toBe('unverified');
  });
  it('preserves existing products when categories are renamed or deactivated', () => {
    const product = saveProduct(input());
    const category = getProductCategories().find(c => c.id === product.categoryId)!;
    saveProductCategory({ nameFr: 'Moteurs', nameEn: 'Engines', parentId: null, active: false }, category.id);
    expect(getProducts()[0].categoryId).toBe(category.id);
    expect(saveProduct({ ...product, notes: 'Keep legacy category' }, product.id).id).toBe(product.id);
    expect(() => saveProduct(input())).toThrow('categoryInvalid');
  });
  it('reads v0 arrays without writing and upgrades the envelope only on an explicit save', async () => {
    const product = saveProduct(input());
    const old = JSON.stringify([product]); localStorage.setItem(PRODUCTS_KEY, old);
    vi.resetModules(); const restored = await import('./product.storage');
    expect(restored.getProducts()).toEqual([product]); expect(localStorage.getItem(PRODUCTS_KEY)).toBe(old);
    restored.saveProduct({ ...product, notes: 'Updated' }, product.id);
    expect(JSON.parse(localStorage.getItem(PRODUCTS_KEY)!)).toMatchObject({ version: 1, records: [{ id: product.id }] });
  });
  it('leaves corrupt, unsupported or unwritable data intact', () => {
    localStorage.setItem(PRODUCTS_KEY, JSON.stringify({ version: 999, records: [] }));
    expect(() => getProducts()).toThrow('productStorage');
    expect(JSON.parse(localStorage.getItem(PRODUCTS_KEY)!).version).toBe(999);
    localStorage.setItem(PRODUCTS_KEY, '{broken'); expect(() => saveProduct(input())).toThrow('productStorage');
    expect(localStorage.getItem(PRODUCTS_KEY)).toBe('{broken');
    localStorage.clear();
    const draft = input(); vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(() => saveProduct(draft)).toThrow('productStorage'); expect(localStorage.getItem(PRODUCTS_KEY)).toBeNull();
  });
});
