import { Autocomplete, createFilterOptions, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import regions from './regions.json';
import { countryName } from './address.utils';
export default function CountryAutocomplete({ code, value, onChange, fieldProps }: { code: string; value: string; onChange: (name: string, code: string) => void; fieldProps?:{id?:string;error?:boolean;helperText?:string;onBlur?:()=>void} }) {
  const { t, i18n } = useTranslation(); const language = i18n.resolvedLanguage ?? 'fr-CA';
  const options = regions.countryCodes.map(code => ({ code, name: countryName(code, language) })).sort((a, b) => a.name.localeCompare(b.name, language));
  const selected = options.find(option => option.code === code);
  return <Autocomplete<{ code: string; name: string }, false, false, true> id={fieldProps?.id} freeSolo options={options} value={selected ?? (value || null)}
    getOptionLabel={option => typeof option === 'string' ? option : option.name}
    isOptionEqualToValue={(a, b) => typeof b !== 'string' && a.code === b.code}
    filterOptions={createFilterOptions<{ code: string; name: string }>({ stringify: option => `${option.name} ${option.code} ${countryName(option.code, 'en-CA')} ${countryName(option.code, 'fr-CA')}` })}
    onInputChange={(_, name, reason) => { if (reason === 'input' || reason === 'clear') onChange(name, ''); }}
    onChange={(_, option) => typeof option === 'string' ? onChange(option, '') : onChange(option?.name ?? '', option?.code ?? '')}
    clearText={t('addresses:clear')} openText={t('addresses:open')} closeText={t('common:close')} noOptionsText={t('addresses:noResults')}
    renderInput={params => <TextField {...params} {...fieldProps} label={t('addresses:country')} />}
  />;
}
