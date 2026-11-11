export type ProductKind = 'stocked' | 'consumable' | 'nonStocked';
export interface ProductCategory {
  id: string;
  code: string;
  parentId: string | null;
  nameFr: string;
  nameEn: string;
  active: boolean;
}

export interface ProductCompatibility {
  id: string;
  make: string;
  model: string;
  generation: string;
  yearFrom: number;
  yearTo: number;
  engine: string;
  notes: string;
  source: string;
  verified: boolean;
}

export interface LocksmithDetails {
  transponderType: string;
  radioFrequency: string;
  bladeType: string;
  fccId: string;
  icReference: string;
  buttonCount: number | null;
  remoteType: string;
  manufacturerCompatibility: string;
  compatibleYears: string;
  xhorseReference: string;
  autelReference: string;
}

export interface ProductInput {
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  subcategoryId: string;
  brand: string;
  manufacturerPartNumber: string;
  oemReference: string;
  alternativeReferences: string[];
  barcode: string;
  primarySupplierId: string;
  unit: string;
  kind: ProductKind;
  purchasePriceCents: number;
  salePriceCents: number;
  currency: 'CAD';
  minimumQuantity: number;
  location: string;
  photo: string;
  notes: string;
  active: boolean;
  locksmith: LocksmithDetails;
  compatibilities: ProductCompatibility[];
}

export interface Product extends ProductInput {
  id: string;
  createdAt: string;
  updatedAt: string;
  priceHistory?: { timestamp: string; purchasePriceCents: number; salePriceCents: number }[];
}
