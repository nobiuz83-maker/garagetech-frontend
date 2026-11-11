import { decimalRatio } from './money';
// Pure arithmetic helper only. Invoice transactions must freeze their own applicable tax rules.
export function taxAmountCents(baseCents: number, ratePercent: number, registered: boolean): number {
  if (!Number.isSafeInteger(baseCents) || baseCents < 0 || !Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) throw new Error('amountInvalid');
  if (!registered) return 0;
  const [rateN, rateD] = decimalRatio(ratePercent);
  const numerator = BigInt(baseCents) * rateN;
  const divisor = 100n * rateD;
  const value = Number((2n * numerator + divisor) / (2n * divisor));
  if (!Number.isSafeInteger(value)) throw new Error('amountInvalid');
  return value;
}
