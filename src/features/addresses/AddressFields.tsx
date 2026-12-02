import { useEffect, useRef, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import AddressAutocomplete from './AddressAutocomplete';
import CityAutocomplete from './CityAutocomplete';
import CountryAutocomplete from './CountryAutocomplete';
import ProvinceAutocomplete from './ProvinceAutocomplete';
import { formatAddress, hasAddress, incompleteAddress, inferCountryCode, isCanada, manualEdit, needsConfirmation, normalizeAddress, normalizePostalCode, validCanadianPostalCode } from './address.utils';
import type { Address, AddressProvider } from './address.types';
export default function AddressFields({ value, onChange, provider, label, confirmReplacement = false, fieldValidation }: { value: Address; onChange: (address: Address) => void; provider?: AddressProvider; label?: string; confirmReplacement?: boolean; fieldValidation?: {error:(key:string)=>string|undefined;hasError:(key:string)=>boolean;onBlur:(key:string)=>void} }) {
  const { t } = useTranslation(); const [confirm, setConfirm] = useState(false); const [advancedExpanded, setAdvancedExpanded] = useState(false);
  const approved=useRef<Address|null>(null);
  useEffect(()=>{if(value.source==='geoapify'||value.manualConfirmed)approved.current=value;},[value]);
  const countryCodeHasError = fieldValidation?.hasError('countryCode') ?? false;
  const [replacement,setReplacement]=useState<Address|null>(null);
  const [postalTouched,setPostalTouched]=useState(false);
  const externalField=(key:string)=>fieldValidation?{id:`setting-garage-addressDetails-${key}`,error:fieldValidation.hasError(key),helperText:fieldValidation.error(key),onBlur:()=>fieldValidation.onBlur(key)}:undefined;
  const countryCode = value.countryCode || inferCountryCode(value.country);
  const invalidPostal = isCanada(value) && !!value.postalCode && !validCanadianPostalCode(value.postalCode);
  function edit(changes: Partial<Address>, compose = true) {
    const next = manualEdit(value, changes);
    if (compose && (!value.formatted || value.source === 'geoapify' && !!(next.houseNumber || next.street) || value.formatted === formatAddress(value) || 'street' in changes || 'houseNumber' in changes)) next.formatted = formatAddress(next);
    onChange(next);
  }
  return <Stack spacing={2}>
    <AddressAutocomplete id={fieldValidation?'setting-garage-addressDetails':undefined} error={fieldValidation?.hasError('')} helperText={fieldValidation?.error('')} onBlur={()=>fieldValidation?.onBlur('')} value={value.formatted} label={label} countryCode={countryCode} provider={provider} onTextChange={formatted => edit({ formatted }, false)} onSelect={suggestion => {if(confirmReplacement&&approved.current&&approved.current.formatted!==suggestion.address.formatted)setReplacement(suggestion.address);else onChange(suggestion.address);}} />
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
      <TextField label={t('addresses:houseNumber')} value={value.houseNumber} onChange={e => edit({ houseNumber: e.target.value })} />
      <TextField label={t('addresses:street')} value={value.street} onChange={e => edit({ street: e.target.value })} />
      <CityAutocomplete value={value.city} countryCode={countryCode} provider={provider} onTextChange={city => edit({ city })} onSelect={suggestion => {
        const a = suggestion.address;
        // A city result supplies municipality data, never rooftop coordinates for a street address.
        edit({ city: a.city, province: a.province, provinceCode: a.provinceCode, country: a.country, countryCode: a.countryCode });
      }} />
      <CountryAutocomplete fieldProps={externalField('country')} value={value.country} code={countryCode} onChange={(country, countryCode) => edit({ country, countryCode })} />
      <ProvinceAutocomplete fieldProps={externalField('province')} value={value.province} code={value.provinceCode} countryCode={countryCode} provider={provider} onChange={(province, provinceCode) => edit({ province, provinceCode })} />
      <TextField label={t('addresses:postalCode')} value={value.postalCode} id={fieldValidation?'setting-garage-addressDetails-postalCode':undefined} error={fieldValidation?fieldValidation.hasError('postalCode'):invalidPostal&&postalTouched} helperText={fieldValidation?.error('postalCode')??(invalidPostal&&postalTouched?t('addresses:postalInvalid'):t('addresses:postalHint'))} onChange={e => edit({ postalCode: e.target.value })} onBlur={() => { setPostalTouched(true);fieldValidation?.onBlur('postalCode');if (isCanada(value) && value.postalCode) onChange({ ...value, postalCode: normalizePostalCode(value.postalCode) }); }} />
    </Box>
    <Accordion expanded={advancedExpanded || countryCodeHasError} onChange={(_, expanded) => setAdvancedExpanded(expanded)} disableGutters elevation={0} sx={{ border: 1, borderColor: 'divider' }}>
      <AccordionSummary expandIcon={<span aria-hidden="true">⌄</span>}>
        <Typography>{t('addresses:advanced')}</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <TextField id={fieldValidation?'setting-garage-addressDetails-countryCode':undefined} error={fieldValidation?.hasError('countryCode')} helperText={fieldValidation?.error('countryCode')} label={t('addresses:countryCode')} value={value.countryCode} slotProps={{ input: { readOnly: true } }} />
          <TextField label={t('addresses:provinceCode')} value={value.provinceCode} slotProps={{ input: { readOnly: true } }} />
          {value.latitude !== undefined && value.longitude !== undefined && <Typography variant="body2">{t('addresses:coordinates', { latitude: value.latitude, longitude: value.longitude })}</Typography>}
        </Stack>
      </AccordionDetails>
    </Accordion>
    {value.source === 'geoapify' && incompleteAddress(value) && <Alert severity="info">{t('addresses:incomplete')}</Alert>}
    {needsConfirmation(value) && <Alert severity="info" action={<Button onClick={() => setConfirm(true)}>{t('addresses:review')}</Button>}>{t('addresses:manualHint')}</Alert>}
    {hasAddress(value) && value.manualConfirmed && <Typography variant="caption">{t('addresses:confirmed')}</Typography>}
    <Dialog open={!!replacement} onClose={()=>{if(approved.current)onChange(approved.current);setReplacement(null);}}><DialogTitle>{t('addresses:replaceTitle')}</DialogTitle><DialogContent>{t('addresses:replaceText')}<Typography>{replacement?.formatted}</Typography></DialogContent><DialogActions><Button onClick={()=>{if(approved.current)onChange(approved.current);setReplacement(null);}}>{t('addresses:keepAddress')}</Button><Button onClick={()=>{if(replacement)onChange(replacement);setReplacement(null);}}>{t('addresses:replaceAddress')}</Button></DialogActions></Dialog>
    <Dialog open={confirm} onClose={() => setConfirm(false)} fullWidth><DialogTitle>{t('addresses:confirmTitle')}</DialogTitle><DialogContent><Typography>{value.formatted}</Typography><Typography sx={{ mt: 2 }}>{t('addresses:confirmText')}</Typography>{invalidPostal && <Alert severity="error">{t('addresses:postalInvalid')}</Alert>}</DialogContent><DialogActions><Button onClick={() => setConfirm(false)}>{t('common:cancel')}</Button><Button disabled={invalidPostal} onClick={() => { onChange({ ...normalizeAddress(value), manualConfirmed: true }); setConfirm(false); }}>{t('addresses:confirm')}</Button></DialogActions></Dialog>
  </Stack>;
}
