import { useEffect, useState } from 'react';
import { Autocomplete, CircularProgress, Link, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { addressProvider } from './geoapify.service';
import type { AddressProvider, AddressSuggestion } from './address.types';
export interface LocationAutocompleteProps {
  value: string; onTextChange: (text: string) => void; onSelect: (suggestion: AddressSuggestion) => void;
  error?: boolean; helperText?: string; onBlur?: () => void; id?: string;
  countryCode?: string; label?: string; provider?: AddressProvider;
}
export default function LocationAutocomplete({ value, onTextChange, onSelect, countryCode, label, provider = addressProvider, type, error, helperText, onBlur, id }: LocationAutocompleteProps & { type?: 'city' | 'state' }) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<{ key: string; options: AddressSuggestion[]; loading: boolean; error: string; done: boolean }>({ key: '', options: [], loading: false, error: '', done: false });
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const key = JSON.stringify([query, countryCode, language, type]);
  const searching = query.trim().length >= 3;
  const current = state.key === key && searching;
  const options = current ? state.options : [];
  const loading = current && state.loading;
  useEffect(() => {
    if (query.trim().length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState({ key, options: [], loading: true, error: '', done: false });
      provider.search({ text: query, language, countryCode, type, signal: controller.signal }).then(options => {
        if (!controller.signal.aborted) setState({ key, options: options.slice(0, 5), loading: false, error: '', done: true });
      }).catch(error => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : '';
        setState({ key, options: [], loading: false, error: ['missingKey', 'invalidKey', 'rateLimit'].includes(message) ? message : 'network', done: true });
      });
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, countryCode, language, type, key, provider]);
  const helpMessage = current && state.error ? t(`addresses:${state.error}`)
    : current && state.done && options.length === 0 ? t('addresses:noResults')
    : !value.trim() || query ? t('addresses:hint') : '';
  return <Stack spacing={0.5}>
    <Autocomplete<AddressSuggestion, false, false, true> id={id} freeSolo options={options} value={value || null} inputValue={value}
      getOptionLabel={option => typeof option === 'string' ? option : option.label}
      getOptionKey={option => typeof option === 'string' ? option : option.id}
      filterOptions={options => options} loading={loading} loadingText={t('addresses:loading')}
      noOptionsText={t('addresses:noResults')} clearText={t('addresses:clear')} openText={t('addresses:open')} closeText={t('common:close')}
      onInputChange={(_, text, reason) => { if (reason === 'input' || reason === 'clear') { setQuery(text); onTextChange(text); } }}
      onChange={(_, option) => {
        setQuery('');
        if (option && typeof option !== 'string') onSelect(option);
        else if (typeof option === 'string') { if (option !== value) onTextChange(option); }
        else onTextChange('');
      }}
      renderInput={params => <TextField {...params} error={error} helperText={helperText} onBlur={onBlur} label={label ?? t('addresses:search')} slotProps={{ ...params.slotProps, input: { ...params.slotProps.input, endAdornment: <>{loading && <CircularProgress size={18} aria-label={t('addresses:loading')} />}{params.slotProps.input.endAdornment}</> } }} />}
    />
    {helpMessage && <Typography variant="caption" color={current && state.error ? 'warning.main' : 'text.secondary'} role={current && state.error ? 'status' : undefined}>
      {helpMessage}
    </Typography>}
    <Typography variant="caption" color="text.secondary">
      <Link href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">{t('addresses:attribution')}</Link>{' · '}
      <Link href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</Link>
    </Typography>
  </Stack>;
}
