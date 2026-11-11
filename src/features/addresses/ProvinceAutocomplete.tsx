import { Autocomplete, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import regions from './regions.json';
import LocationAutocomplete from './LocationAutocomplete';
import type { AddressProvider } from './address.types';
export default function ProvinceAutocomplete({ value, code, countryCode, onChange, provider, fieldProps }: {
  value: string; code: string; countryCode: string; onChange: (name: string, code: string) => void; provider?: AddressProvider; fieldProps?:{id?:string;error?:boolean;helperText?:string;onBlur?:()=>void};
}) {
  const { t, i18n } = useTranslation(); const english = i18n.resolvedLanguage?.startsWith('en');
  if (countryCode && !['CA', 'US'].includes(countryCode)) return <LocationAutocomplete {...fieldProps} type="state" label={t('addresses:province')} value={value} countryCode={countryCode} onTextChange={name => onChange(name, '')} onSelect={suggestion => onChange(suggestion.address.province, suggestion.address.provinceCode)} provider={provider} />;
  const options = regions.subdivisions.filter(s => s.countryCode === countryCode);
  const name = (option: typeof options[number]) => english ? option.nameEn : option.nameFr;
  return <Autocomplete<typeof regions.subdivisions[number], false, false, true> id={fieldProps?.id} freeSolo options={options} value={options.find(s => s.code === code) ?? (value || null)}
    getOptionLabel={option => typeof option === 'string' ? option : name(option)} isOptionEqualToValue={(a, b) => typeof b !== 'string' && a.code === b.code}
    onInputChange={(_, name, reason) => { if (reason === 'input' || reason === 'clear') onChange(name, ''); }}
    onChange={(_, option) => typeof option === 'string' ? onChange(option, '') : onChange(option ? name(option) : '', option?.code ?? '')}
    clearText={t('addresses:clear')} openText={t('addresses:open')} closeText={t('common:close')} noOptionsText={t('addresses:noResults')}
    renderInput={params => <TextField {...params} {...fieldProps} label={t('addresses:province')} />}
  />;
}
