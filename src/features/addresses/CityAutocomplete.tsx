import { useTranslation } from 'react-i18next';
import LocationAutocomplete from './LocationAutocomplete';
import type { LocationAutocompleteProps } from './LocationAutocomplete';
export default function CityAutocomplete(props: LocationAutocompleteProps) {
  const { t } = useTranslation();
  return <LocationAutocomplete {...props} type="city" label={props.label ?? t('addresses:city')} />;
}
