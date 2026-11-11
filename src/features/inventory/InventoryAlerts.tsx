import { Alert, Button, Stack } from '@mui/material';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { inventoryAlerts } from './inventory.reports';
import { useCommerceData } from './commerce.hooks';
export default function InventoryAlerts() {
  const { t } = useTranslation();
  const store = useCommerceData(inventoryAlerts);
  return <Stack spacing={1} sx={{ mt: 3 }}>{store.error && <Alert severity="error">{t('commerce:commerceStorage')}</Alert>}{store.data?.map((a, i) => <Alert key={i} severity="warning">{t(`commerce:${a.type}`)} · {a.reference}</Alert>)}{!!store.data?.length && <Button component={Link} to="/inventory">{t('commerce:inventory')}</Button>}</Stack>;
}
