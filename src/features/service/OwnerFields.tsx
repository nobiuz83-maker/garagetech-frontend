import { useState } from "react";
import { Alert, Autocomplete, Button, Stack, TextField } from "@mui/material";
import { useTranslation } from "react-i18next";
import ClientForm from "../clients/ClientForm";
import type { VehicleDraft } from "../clients/ClientForm";
import type { ClientInput } from "../clients/client.types";
import { addClient, getClients } from "../clients/client.storage";
import { saveApiClient } from "../clients/client.repository";
import { addVehicle, getVehicles } from "../vehicles/vehicle.storage";
import { isClientApiEnabled } from "../../app/api/clientVehicleSnapshot";
import { getErrorKey } from "../../app/i18n/errors";

interface OwnerFieldsProps {
  clientId: string;
  vehicleId: string;
  fieldErrors?: Partial<Record<"clientId" | "vehicleId", string>>;
  onChange: (clientId: string, vehicleId: string) => void;
}

export default function OwnerFields({ clientId, vehicleId, fieldErrors = {}, onChange }: OwnerFieldsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState("");
  const clients = getClients();
  const vehicles = getVehicles().filter((vehicle) => vehicle.clientId === clientId);

  async function handleCreateClient(input: ClientInput, drafts: VehicleDraft[]): Promise<void> {
    if (saving || drafts.length === 0) return;
    setSaving(true);
    setErrorKey("");
    try {
      const client = isClientApiEnabled
        ? await saveApiClient(undefined, input, drafts)
        : addClient(input, drafts[0]);
      if (!isClientApiEnabled) {
        for (const draft of drafts.slice(1)) addVehicle(client.id, draft);
      }
      const firstVehicle = getVehicles().find((vehicle) => vehicle.clientId === client.id);
      onChange(client.id, firstVehicle?.id ?? "");
      setOpen(false);
    } catch (error) {
      setErrorKey(getErrorKey(error, "service:storage"));
    } finally {
      setSaving(false);
    }
  }

  return <Stack spacing={2}>
    <Autocomplete
      options={clients}
      value={clients.find((client) => client.id === clientId) ?? null}
      getOptionLabel={(client) => `${client.firstName} ${client.lastName}`}
      isOptionEqualToValue={(option, selectedClient) => option.id === selectedClient.id}
      onChange={(_, selectedClient) => onChange(selectedClient?.id ?? "", "")}
      renderInput={(parameters) => <TextField {...parameters} required label={t("service:client")} error={Boolean(fieldErrors.clientId)} helperText={fieldErrors.clientId ? t(fieldErrors.clientId) : undefined} />}
    />
    <Button onClick={() => setOpen(true)}>{t("clients:add")}</Button>
    <Autocomplete
      options={vehicles}
      value={vehicles.find((vehicle) => vehicle.id === vehicleId) ?? null}
      getOptionLabel={(vehicle) => `${vehicle.make} ${vehicle.model} · ${vehicle.licensePlate}`}
      isOptionEqualToValue={(option, selectedVehicle) => option.id === selectedVehicle.id}
      onChange={(_, selectedVehicle) => onChange(clientId, selectedVehicle?.id ?? "")}
      renderInput={(parameters) => <TextField {...parameters} required label={t("service:vehicle")} error={Boolean(fieldErrors.vehicleId)} helperText={fieldErrors.vehicleId ? t(fieldErrors.vehicleId) : undefined} />}
    />
    {errorKey && <Alert severity="error">{t(errorKey)}</Alert>}
    <ClientForm open={open} saving={saving} client={null} onClose={() => setOpen(false)} onSave={handleCreateClient} />
  </Stack>;
}
