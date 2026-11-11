import type { Product } from './product.types';
import type { Vehicle } from '../vehicles/vehicle.types';
export function productCompatibility(product: Pick<Product, 'compatibilities'>, vehicle: Pick<Vehicle, 'make' | 'model' | 'year'>): 'verified' | 'unverified' | 'noMatch' {
  const normalize = (text: string) => text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const candidates = product.compatibilities.filter(entry => normalize(entry.make) === normalize(vehicle.make)
    && normalize(entry.model) === normalize(vehicle.model) && vehicle.year >= entry.yearFrom && vehicle.year <= entry.yearTo);
  // Existing vehicle records lack engine and generation; those restrictions cannot be verified automatically.
  if (candidates.some(entry => entry.verified && entry.source.trim() && !entry.engine.trim() && !entry.generation.trim())) return 'verified';
  return candidates.length || !product.compatibilities.length ? 'unverified' : 'noMatch';
}
