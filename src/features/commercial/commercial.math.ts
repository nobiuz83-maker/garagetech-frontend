import { decimalRatio, lineCents, sumCents } from '../settings/money';
import { taxAmountCents } from '../settings/tax.math';
import type { CommercialLine, CommercialDocument } from './commercial.types';
import type { GarageSettings } from '../settings/settings.types';
export function documentTotals(lines: CommercialLine[], taxes: GarageSettings['taxes'], date: string) {
  let subtotal = 0n, discounts = 0n, gstBase = 0n, qstBase = 0n;

  const calculated = lines.map(line => {
    if (!line.description.trim() || !Number.isFinite(line.quantity) || line.quantity <= 0 || !Number.isSafeInteger(line.discountCents) || line.discountCents < 0) throw new Error('invalidLine');

    const gross = lineCents(line.quantity, line.unitPriceCents);

    if (line.discountCents > gross) throw new Error('invalidLine');

    const net = BigInt(gross - line.discountCents) * (line.type === 'discount' ? -1n : 1n);

    subtotal += net;

    discounts += BigInt(line.discountCents) + (line.type === 'discount' ? -net : 0n);

    if (line.gst) gstBase += net;

    if (line.qst) qstBase += net;

    return { id: line.id, netCents: Number(net) };
  });

  const safe = (v: bigint) => {
    if (v < 0n || v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('invalidLine');

    return Number(v);
  };

  const active = (tax: GarageSettings['taxes']['gst']) => {
    if (!tax.registered || tax.registrationEffectiveDate && date < tax.registrationEffectiveDate) return false;

    if (tax.rateEffectiveDate && date < tax.rateEffectiveDate) throw new Error('taxHistoryRequired');

    return tax.registered && (!tax.registrationEffectiveDate || date >= tax.registrationEffectiveDate);
  };

  const gstCents = taxAmountCents(safe(gstBase), taxes.gst.ratePercent, active(taxes.gst));

  const qstCents = taxAmountCents(safe(qstBase), taxes.qst.ratePercent, active(taxes.qst));

  const subtotalCents = safe(subtotal);

  return { lines: calculated, subtotalCents, discountCents: safe(discounts), gstBaseCents: safe(gstBase), qstBaseCents: safe(qstBase), gstCents, qstCents, totalCents: sumCents([subtotalCents, gstCents, qstCents]) };
}
export function totalsFor(document: CommercialDocument) {
  return document.creditTotals ?? document.frozenTotals ?? documentTotals(document.lines, document.taxes, document.date);
}

// Allocate the original, already rounded line amounts cumulatively. The last
// partial credit receives any remaining cent; taxes use the same cumulative rule.
export function calculateCredit(invoice: CommercialDocument, previous: import('./commercial.types').CreditNote[], requested: CommercialLine[]) {
  const fraction = (value: number) => decimalRatio(value);

  const add = ([a, b]: [bigint, bigint], [c, d]: [bigint, bigint]): [bigint, bigint] => [a * d + c * b, b * d];

  const proportional = (cents: number, quantity: [bigint, bigint], whole: number) => {
    const [wn, wd] = fraction(whole), n = BigInt(Math.abs(cents)) * quantity[0] * wd, den = quantity[1] * wn;

    return Number((2n * n + den) / (2n * den)) * Math.sign(cents);
  };

  const allPrior = previous.flatMap(c => c.lines), originalTotals = totalsFor(invoice);

  let cumulativeSubtotal = 0n, cumulativeGstBase = 0n, cumulativeQstBase = 0n, discount = 0n;

  const safe = (v: bigint) => {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) throw new Error('amountInvalid');
    return n;
  };

  const normalized: CommercialLine[] = [], netLines: { id: string; netCents: number }[] = [];

  for (const original of invoice.lines) {
    const requestedLine = requested.find(l => l.id === original.id);

    if (requestedLine && (JSON.stringify({ ...requestedLine, quantity: original.quantity, discountCents: original.discountCents }) !== JSON.stringify(original) || !Number.isFinite(requestedLine.quantity) || requestedLine.quantity <= 0)) throw new Error('invalidLine');

    const priorQty = allPrior.filter(l => l.id === original.id).reduce((q, l) => add(q, fraction(l.quantity)), [0n, 1n] as [bigint, bigint]);

    const totalQty = requestedLine ? add(priorQty, fraction(requestedLine.quantity)) : priorQty;

    const [wn, wd] = fraction(original.quantity);

    if (totalQty[0] * wd > wn * totalQty[1]) throw new Error('invalidLine');

    const originalNet = originalTotals.lines.find(l => l.id === original.id)!.netCents;

    const allocated = proportional(originalNet, totalQty, original.quantity);

    cumulativeSubtotal += BigInt(allocated);
    if (original.gst) cumulativeGstBase += BigInt(allocated);
    if (original.qst) cumulativeQstBase += BigInt(allocated);

    if (requestedLine) {
      const priorNet = safe(previous.reduce((sum, c) => sum + BigInt(c.totals.lines.find(l => l.id === original.id)?.netCents ?? 0), 0n));

      const discountCents = proportional(original.discountCents, fraction(requestedLine.quantity), original.quantity);

      normalized.push({ ...requestedLine, discountCents });
      netLines.push({ id: original.id, netCents: allocated - priorNet });
      discount += BigInt(discountCents);
    }
  }

  if (normalized.length !== requested.length || !normalized.length || new Set(requested.map(l => l.id)).size !== requested.length) throw new Error('invalidLine');

  const priorSum = (key: 'subtotalCents' | 'gstBaseCents' | 'qstBaseCents' | 'gstCents' | 'qstCents') => previous.reduce((sum, c) => sum + BigInt(c.totals[key]), 0n);

  const active = (tax: GarageSettings['taxes']['gst']) => tax.registered && (!tax.registrationEffectiveDate || invoice.date >= tax.registrationEffectiveDate);

  const gstCents = taxAmountCents(safe(cumulativeGstBase), invoice.taxes.gst.ratePercent, active(invoice.taxes.gst)) - safe(priorSum('gstCents'));

  const qstCents = taxAmountCents(safe(cumulativeQstBase), invoice.taxes.qst.ratePercent, active(invoice.taxes.qst)) - safe(priorSum('qstCents'));

  const subtotalCents = safe(cumulativeSubtotal - priorSum('subtotalCents'));

  const totalCents = subtotalCents + gstCents + qstCents;

  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw new Error('invalidLine');

  return { lines: normalized, totals: { lines: netLines, subtotalCents, discountCents: safe(discount), gstBaseCents: safe(cumulativeGstBase - priorSum('gstBaseCents')), qstBaseCents: safe(cumulativeQstBase - priorSum('qstBaseCents')), gstCents, qstCents, totalCents } };
}
