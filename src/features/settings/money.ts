// Decimal arithmetic uses integer ratios, then rounds half up exactly once per line.
export function decimalRatio(value: number | string): [bigint, bigint] {
  const text = String(value);
  if (!/^\d+(\.\d+)?(e[+-]?\d+)?$/i.test(text)) throw new Error('amountInvalid');
  const [mantissa, exponentText = '0'] = text.toLowerCase().split('e');
  const exponent = Number(exponentText);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 308) throw new Error('amountInvalid');
  const [whole, fraction = ''] = mantissa.split('.');
  const power = exponent - fraction.length;
  return power >= 0 ? [BigInt(whole + fraction) * 10n ** BigInt(power), 1n]
    : [BigInt(whole + fraction), 10n ** BigInt(-power)];
}
function safe(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0) throw new Error('amountInvalid');
  return result;
}
function rounded(numerator: bigint, denominator: bigint): number {
  return safe((numerator * 2n + denominator) / (denominator * 2n));
}

export function toCents(value: number | string): number {
  const [n, d] = decimalRatio(value);
  // User-entered CAD prices have at most two meaningful decimal places.
  if ((n * 100n) % d !== 0n) throw new Error('amountInvalid');
  return safe(n * 100n / d);
}

export function lineCents(quantity: number, unitPriceCents: number): number {
  if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) throw new Error('amountInvalid');
  const [n, d] = decimalRatio(quantity);
  return rounded(n * BigInt(unitPriceCents), d);
}

export function hourlyCents(rateCents: number, minutes: number): number {
  if (!Number.isSafeInteger(rateCents) || rateCents < 0) throw new Error('amountInvalid');
  const [n, d] = decimalRatio(minutes);
  return rounded(BigInt(rateCents) * n, d * 60n);
}

export function hoursCents(rateCents: number, hours: number): number {
  return lineCents(hours, rateCents);
}

export function sumCents(values: number[]): number {
  return safe(values.reduce((sum, value) => {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('amountInvalid');
    return sum + BigInt(value);
  }, 0n));
}

// Legacy interventions stored decimal-dollar rates, including sub-cent precision.
export function dollarLineCents(quantity: number, unitPrice: number): number {
  const [quantityN, quantityD] = decimalRatio(quantity);
  const [priceN, priceD] = decimalRatio(unitPrice);
  return rounded(quantityN * priceN * 100n, quantityD * priceD);
}
