import { useState } from 'react';
import { Alert, Autocomplete, Button, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ClientForm from '../clients/ClientForm';
import { addClient, getClients } from '../clients/client.storage';
import { addVehicle, getVehicles } from '../vehicles/vehicle.storage';
export default function OwnerFields({ clientId, vehicleId, onChange }: { clientId: string; vehicleId: string; onChange: (clientId: string, vehicleId: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const clients = getClients();
  const vehicles = getVehicles().filter(v => v.clientId === clientId);
  return <Stack spacing={2}>

    <Autocomplete options={clients} value={clients.find(c => c.id === clientId) ?? null} getOptionLabel={c => `${c.firstName} ${c.lastName}`} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, c) => onChange(c?.id ?? '', '')} renderInput={params => <TextField {...params} required label={t('service:client')} />} />

    <Button onClick={() => setOpen(true)}>
      {t('clients:add')}
    </Button>

    <Autocomplete options={vehicles} value={vehicles.find(v => v.id === vehicleId) ?? null} getOptionLabel={v => `${v.make} ${v.model} · ${v.licensePlate}`} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, v) => onChange(clientId, v?.id ?? '')} renderInput={params => <TextField {...params} required label={t('service:vehicle')} />} />

    {error && <Alert severity="error">
      {t('service:storage')}
    </Alert>}

    <ClientForm open={open} client={null} onClose={() => setOpen(false)} onSave={(input, drafts) => {
      try {
        const client = addClient(input, drafts[0]);
        for (const draft of drafts.slice(1)) addVehicle(client.id, draft);
        onChange(client.id, getVehicles().find(v => v.clientId === client.id)?.id ?? '');
        setOpen(false); setError(false);
      } catch { setError(true); }
    }} />

  </Stack>;
}
