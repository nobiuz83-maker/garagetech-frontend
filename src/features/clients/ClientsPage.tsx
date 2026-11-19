import { assertVehicleHasNoLocalReferences } from "../../app/api/localDataReferences";
import { isClientApiEnabled } from "../../app/api/clientVehicleSnapshot";
import { archiveApiClient, saveApiClient } from "./client.repository";
import { getErrorKey } from "../../app/i18n/errors";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import { Add } from "@mui/icons-material";

import ClientForm from "./ClientForm";
import type { VehicleDraft } from "./ClientForm";
import ClientList from "./ClientList";

import type { Client, ClientInput } from "./client.types";

import {
  addClient,
  deleteClient,
  getClientVehicleCount,
  getClients,
  updateClient,
} from "./client.storage";
import {
  addVehicle,
  deleteVehicle,
  getVehiclesByClient,
  updateVehicle,
} from "../vehicles/vehicle.storage";

export default function ClientsPage() {
  const { t } = useTranslation();
  const [clients, setClients] = useState<Client[]>(getClients);
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState("");
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [selectedClient, setSelectedClient] =
    useState<Client | null>(null);

  const [clientToDelete, setClientToDelete] =
    useState<Client | null>(null);

  const clientsWithoutVehicles = clients.filter(
    (client) => getClientVehicleCount(client.id) === 0
  );

  const filteredClients = clients.filter((client) => {
    const text = [
      client.firstName,
      client.lastName,
      client.phone,
      client.email,
    ].join(" ").toLowerCase();

    return text.includes(search.toLowerCase().trim());
  });

  function refreshClients() {
    setClients(getClients());
  }

  function handleAdd() {
    setSelectedClient(null);
    setFormOpen(true);
  }

  function handleEdit(client: Client) {
    setSelectedClient(client);
    setFormOpen(true);
  }

  async function handleSave(
    input: ClientInput,
    vehicles: VehicleDraft[]
  ) {
    if (saving) return;
    setSaving(true);
    try {
      if (vehicles.length === 0) {
        throw new Error(
          "VEHICLE_REQUIRED"
        );
      }

      if (isClientApiEnabled) {
        await saveApiClient(selectedClient?.id, input, vehicles);
      } else if (selectedClient) {
        const clientId = selectedClient.id;
        const existingVehicles = getVehiclesByClient(clientId);
        for (const existingVehicle of existingVehicles) {
          if (!vehicles.some((vehicle) => !vehicle.isNew && vehicle.id === existingVehicle.id)) {
            assertVehicleHasNoLocalReferences(existingVehicle.id);
          }
        }

        for (const vehicle of vehicles) {
          if (vehicle.isNew) {
            addVehicle(clientId, vehicle);
          } else {
            updateVehicle(vehicle.id, vehicle);
          }
        }

        for (const existingVehicle of existingVehicles) {
          const stillPresent = vehicles.some(
            (vehicle) =>
              !vehicle.isNew &&
              vehicle.id === existingVehicle.id
          );

          if (!stillPresent) {
            deleteVehicle(existingVehicle.id);
          }
        }

        updateClient(clientId, input);
      } else {
        const [firstVehicle, ...otherVehicles] = vehicles;
        const newClient = addClient(input, firstVehicle);

        try {
          for (const vehicle of otherVehicles) {
            addVehicle(newClient.id, vehicle);
          }
        } catch (error) {
          deleteClient(newClient.id);
          throw error;
        }
      }

      refreshClients();
      setFormOpen(false);
      setSelectedClient(null);
    } catch (error) {
      setErrorKey(getErrorKey(error, "errors:save"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!clientToDelete || saving) return;
    setSaving(true);
    try {
      if (isClientApiEnabled) await archiveApiClient(clientToDelete.id);
      else deleteClient(clientToDelete.id);
      refreshClients();
      setClientToDelete(null);
    } catch (error) {
      setErrorKey(getErrorKey(error, "errors:delete"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box>
      {errorKey && <Alert severity="error" onClose={() => setErrorKey("")} sx={{ mb: 2 }}>{t(errorKey)}</Alert>}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{
          mb: 3,
          justifyContent: "space-between",
          alignItems: { xs: "stretch", sm: "center" },
        }}
      >
        <Typography variant="h5" sx={{ fontWeight: 600 }}>
          {t("clients:title")}
        </Typography>

        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={handleAdd}
        >
          {t("clients:add")}
        </Button>
      </Stack>

      {clientsWithoutVehicles.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("clients:withoutVehicles", { names: clientsWithoutVehicles.map((client) => `${client.firstName} ${client.lastName}`).join(", ") })}
        </Alert>
      )}

      <TextField
        label={t("clients:search")}
        placeholder={t("clients:searchPlaceholder")}
        fullWidth
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        sx={{ mb: 3 }}
      />

      <ClientList
        clients={filteredClients}
        onEdit={handleEdit}
        onDelete={setClientToDelete}
      />

      {formOpen && (
        <ClientForm
          key={selectedClient?.id ?? "new"}
          open={formOpen}
          client={selectedClient}
          onClose={() => setFormOpen(false)}
          onSave={handleSave}
          saving={saving}
        />
      )}

      <Dialog
        open={clientToDelete !== null}
        onClose={() => setClientToDelete(null)}
      >
        <DialogTitle>{t("clients:deleteTitle")}</DialogTitle>

        <DialogContent>
          <DialogContentText>
            {t("clients:deleteConfirmation", { name: `${clientToDelete?.firstName ?? ""} ${clientToDelete?.lastName ?? ""}` })}
          </DialogContentText>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setClientToDelete(null)}>
            {t("common:cancel")}
          </Button>

          <Button color="error" onClick={handleDelete} disabled={saving}>
            {t("common:delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
