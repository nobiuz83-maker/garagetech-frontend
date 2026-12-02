import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getErrorKey } from '../../app/i18n/errors';
import { focusFirstInvalidField, mapApiValidationErrors } from '../../app/forms/fieldValidation';
import { formatCurrency } from '../../app/i18n/formatters';
import { units } from '../inventory/inventory.math';
import { sumCents } from '../settings/money';
import { consumeServerPart, loadServerPartLines, loadServerProducts, reverseServerPart } from '../inventory/inventory.repository';
import type { ServerPartLine, ServerProduct } from '../inventory/inventory.repository';

export default function ServerInterventionParts({ interventionId, laborCents }: { interventionId: string; laborCents: number }) {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState<ServerProduct[]>([]);
  const [lines, setLines] = useState<ServerPartLine[]>([]);
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState<'consume' | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const productFieldError = !productId ? 'validation:required' : fieldErrors.productId;
  const quantityFieldError = !units(quantity) ? 'validation:required' : fieldErrors.quantity;
  const reasonFieldError = !reason.trim() ? 'validation:required' : fieldErrors.reason;

  useEffect(() => {
    if (submitted) focusFirstInvalidField();
  }, [submitted, productFieldError, quantityFieldError, reasonFieldError]);

  useEffect(() => {
    let active = true;
    Promise.all([loadServerProducts(), loadServerPartLines(interventionId)]).then(([loadedProducts, loadedLines]) => {
      if (active) { setProducts(loadedProducts); setLines(loadedLines); }
    }).catch((cause: unknown) => { if (active) setError(getErrorKey(cause, 'api:requestFailed')); });
    return () => { active = false; };
  }, [interventionId]);

  async function refresh() {
    const [loadedProducts, loadedLines] = await Promise.all([loadServerProducts(), loadServerPartLines(interventionId)]);
    setProducts(loadedProducts); setLines(loadedLines);
  }

  async function confirmOperation() {
    if (busy || !confirmation) return;
    setBusy(true); setError('');
    let operation = '';
    let saved = false;
    try {
      if (confirmation === 'consume') {
        const quantityUnits = units(quantity);
        setSubmitted(true);
        if (productFieldError || quantityFieldError) return;
        operation = 'inventory.consume';
        const pending = await prepareWorkflowOperation(operation, JSON.stringify({ interventionId, productId, quantityUnits }));
        await consumeServerPart(interventionId, pending.id, pending.key, productId, quantityUnits, pending.key);
      } else {
        setSubmitted(true);
        if (reasonFieldError) return;
        operation = 'inventory.reverse';
        const pending = await prepareWorkflowOperation(operation, JSON.stringify({ interventionId, lineId: confirmation, reason: reason.trim() }));
        await reverseServerPart(interventionId, confirmation, pending.id, reason.trim(), pending.key);
      }
      saved = true;
      await refresh(); completeWorkflowOperation(operation);
      setQuantity(''); setReason(''); setConfirmation(null);
    } catch (cause) {
      const mappedErrors = mapApiValidationErrors(cause, ['productId', 'quantity', 'reason']);
      if (Object.keys(mappedErrors).length) setFieldErrors(mappedErrors);
      if (!saved && operation && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation(operation);
      const message = cause instanceof Error ? cause.message : '';
      setError(message === 'pendingOperation' ? 'commercial:pendingOperation' : getErrorKey(cause, 'api:requestFailed'));
    } finally { setBusy(false); }
  }

  return <Stack spacing={1}>
    <Typography variant="h6">{t('commerce:usedParts')}</Typography>
    {error && <Alert severity="error">{t(error)}</Alert>}
    {lines.map(line => <Stack key={line.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: 'center' }}>
      <Typography sx={{ flexGrow: 1 }}>{line.sku} · {i18n.resolvedLanguage?.startsWith('en') ? line.nameEn || line.nameFr : line.nameFr} · {line.quantityUnits / 1000} × {formatCurrency(line.unitPriceCents / 100)} = {formatCurrency(line.totalCents / 100)} {line.reversedAt && `· ${t('commerce:serverReversed')}`}</Typography>
      {!line.reversedAt && <Button disabled={busy} onClick={() => { setReason(''); setConfirmation(line.id); }}>{t('commerce:serverReverse')}</Button>}
    </Stack>)}
    <Typography>{t('service:partsCost')}: {formatCurrency(sumCents(lines.filter(line => !line.reversedAt).map(line => line.totalCents)) / 100)} · {t('service:subtotal')}: {formatCurrency(sumCents([laborCents, ...lines.filter(line => !line.reversedAt).map(line => line.totalCents)]) / 100)}</Typography>
    <TextField required select label={t('commerce:product')} value={productId} error={submitted && !!productFieldError} helperText={submitted && productFieldError ? t(productFieldError) : undefined} onChange={event => { setProductId(event.target.value); setFieldErrors(current => ({ ...current, productId: '' })); }}>
      {products.map(product => <MenuItem key={product.id} value={product.id}>{product.sku} · {product.nameFr} · {t('commerce:available')}: {product.availableUnits / 1000}</MenuItem>)}
    </TextField>
    <TextField required label={t('commerce:quantity')} value={quantity} error={submitted && !!quantityFieldError} helperText={submitted && quantityFieldError ? t(quantityFieldError) : undefined} onChange={event => { setQuantity(event.target.value); setFieldErrors(current => ({ ...current, quantity: '' })); }} />
    <Button disabled={busy} onClick={() => { setSubmitted(true); if (productFieldError || quantityFieldError) return; setConfirmation('consume'); }}>{t('commerce:serverConsume')}</Button>
    <Dialog open={!!confirmation} onClose={() => setConfirmation(null)}>
      <DialogTitle>{t(confirmation === 'consume' ? 'commerce:serverConfirmConsume' : 'commerce:serverConfirmReverse')}</DialogTitle>
      {confirmation !== 'consume' && <DialogContent><TextField required label={t('commerce:reason')} value={reason} error={submitted && !!reasonFieldError} helperText={submitted && reasonFieldError ? t(reasonFieldError) : undefined} onChange={event => { setReason(event.target.value); setFieldErrors(current => ({ ...current, reason: '' })); }} /></DialogContent>}
      <DialogActions><Button onClick={() => { setConfirmation(null); setSubmitted(false); }}>{t('common:cancel')}</Button><Button disabled={busy} onClick={() => void confirmOperation()}>{t('commercial:confirm')}</Button></DialogActions>
    </Dialog>
  </Stack>;
}
