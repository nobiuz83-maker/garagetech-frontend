import { lineCents } from '../settings/money';
export function units(value: string | number): number {
  const text = String(value).replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(text)) throw new Error('quantityInvalid');
  const [whole, decimals = ''] = text.split('.');
  const result = Number(BigInt(whole) * 1000n + BigInt(decimals.padEnd(3, '0')));
  if (!Number.isSafeInteger(result)) throw new Error('quantityInvalid');
  return result;
}

export function roundRatio(n: bigint, d: bigint): number {
  if (n < 0n || d <= 0n) throw new Error('amountInvalid');
  const result = Number((2n * n + d) / (2n * d));
  if (!Number.isSafeInteger(result)) throw new Error('amountInvalid');
  return result;
}

export const quantityCost = (quantityUnits: number, priceCents: number) => roundRatio(BigInt(quantityUnits) * BigInt(priceCents), 1000n);
export function allocate(totalCents: number, weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
  if (!total || !totalCents) return weights.map(() => 0);
  const amounts = weights.map(weight => Number(BigInt(totalCents) * BigInt(weight) / total));
  let left = totalCents - amounts.reduce((sum, amount) => sum + amount, 0);
  const priority = weights.map((weight, index) => ({ index, remainder: BigInt(totalCents) * BigInt(weight) % total })).sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (const item of priority) {
    if (!left) break;
    amounts[item.index]++;
    left--;
  }
  return amounts;
}

export function margins(costCents: number, saleCents: number) {
  return { grossMarginPercent: saleCents ? (saleCents - costCents) / saleCents * 100 : null, markupPercent: costCents ? (saleCents - costCents) / costCents * 100 : null };
}

export function saleFromMarkup(costCents: number, percent: number): number {
  return lineCents(1 + percent / 100, costCents);
}

export function proportionalValue(valueCents: number, physicalUnits: number, quantityUnits: number): number {
  if (!physicalUnits) return 0;
  return roundRatio(BigInt(valueCents) * BigInt(quantityUnits), BigInt(physicalUnits));
}
