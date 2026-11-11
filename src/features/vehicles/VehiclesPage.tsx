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
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import { Add } from "@mui/icons-material";

import { getClients } from "../clients/client.storage";
import type { Client } from "../clients/client.types";

import VehicleForm from "./VehicleForm";
import VehicleList from "./VehicleList";

import type { Vehicle, VehicleInput } from "./vehicle.types";

import {
  addVehicle,
  deleteVehicle,
  getVehicles,
  updateVehicle,
} from "./vehicle.storage";

export default function VehiclesPage() {
  const { t } = useTranslation();
  const [clients] = useState<Client[]>(getClients);
  const [vehicles, setVehicles] = useState<Vehicle[]>(getVehicles);

  const [search, setSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState("");

  const [ownerDialogOpen, setOwnerDialogOpen] = useState(false);
  const [vehicleFormOpen, setVehicleFormOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] =
    useState<Vehicle | null>(null);

  const [vehicleToDelete, setVehicleToDelete] =
    useState<Vehicle | null>(null);

  const [error, setError] = useState("");

  const filteredVehicles = vehicles.filter((vehicle) => {
    const owner = clients.find(
      (client) => client.id === vehicle.clientId
    );

    const text = [
      vehicle.make,
      vehicle.model,
      vehicle.year,
      vehicle.vin,
      vehicle.licensePlate,
      owner?.firstName,
      owner?.lastName,
    ].join(" ").toLowerCase();

    return text.includes(search.toLowerCase().trim());
  });

  function refreshVehicles() {
    setVehicles(getVehicles());
  }

  function handleAdd() {
    setError("");
    setSelectedVehicle(null);
    setSelectedClientId("");
    setOwnerDialogOpen(true);
  }

  function handleEdit(vehicle: Vehicle) {
    setError("");
    setSelectedVehicle(vehicle);
    setSelectedClientId(vehicle.clientId);
    setVehicleFormOpen(true);
  }

  function handleSave(input: VehicleInput) {
    try {
      if (selectedVehicle) {
        updateVehicle(selectedVehicle.id, input);
      } else {
        if (!selectedClientId) {
          setError("errors:selectClient");
          return;
        }

        if (!clients.some((client) => client.id === selectedClientId)) {
          setError("errors:clientMissing");
          return;
        }

        addVehicle(selectedClientId, input);
      }

      refreshVehicles();
      setVehicleFormOpen(false);
      setSelectedVehicle(null);
      setError("");
    } catch (err) {
      setError(
        getErrorKey(err, "errors:save")
      );
    }
  }

  function handleDelete() {
    if (!vehicleToDelete) return;

    try {
      deleteVehicle(vehicleToDelete.id);
      refreshVehicles();
      setVehicleToDelete(null);
      setError("");
    } catch (err) {
      setVehicleToDelete(null);
      setError(
        getErrorKey(err, "errors:delete")
      );
    }
  }

  return (
    <Box>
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
          {t("vehicles:title")}
        </Typography>

        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={handleAdd}
          disabled={clients.length === 0}
        >
          {t("vehicles:add")}
        </Button>
      </Stack>

      {error && (
        <Alert
          severity="error"
          onClose={() => setError("")}
          sx={{ mb: 2 }}
        >
          {t(error)}
        </Alert>
      )}

      <TextField
        label={t("vehicles:search")}
        placeholder={t("vehicles:searchPlaceholder")}
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        sx={{ mb: 3 }}
      />

      <VehicleList
        vehicles={filteredVehicles}
        clients={clients}
        onEdit={handleEdit}
        onDelete={setVehicleToDelete}
      />

      <Dialog
        open={ownerDialogOpen}
        onClose={() => setOwnerDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t("vehicles:chooseOwner")}</DialogTitle>

        <DialogContent>
          <TextField
            select
            label={t("vehicles:client")}
            fullWidth
            required
            value={selectedClientId}
            onChange={(e) => setSelectedClientId(e.target.value)}
            sx={{ mt: 1 }}
          >
            {clients.map((client) => (
              <MenuItem key={client.id} value={client.id}>
                {client.firstName} {client.lastName}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setOwnerDialogOpen(false)}>
            {t("common:cancel")}
          </Button>

          <Button
            variant="contained"
            onClick={() => {
              setOwnerDialogOpen(false);
              setVehicleFormOpen(true);
            }}
            disabled={!selectedClientId}
          >
            {t("common:continue")}
          </Button>
        </DialogActions>
      </Dialog>

      <VehicleForm
        open={vehicleFormOpen}
        vehicle={selectedVehicle}
        error={error}
        onClose={() => {
          setVehicleFormOpen(false);
          setSelectedVehicle(null);
          setError("");
        }}
        onSave={handleSave}
      />

      <Dialog
        open={vehicleToDelete !== null}
        onClose={() => setVehicleToDelete(null)}
      >
        <DialogTitle>{t("vehicles:deleteTitle")}</DialogTitle>

        <DialogContent>
          <DialogContentText>
            {t("vehicles:deleteConfirmation", { vehicle: `${vehicleToDelete?.make ?? ""} ${vehicleToDelete?.model ?? ""}` })}
          </DialogContentText>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setVehicleToDelete(null)}>
            {t("common:cancel")}
          </Button>

          <Button color="error" onClick={handleDelete}>
            {t("common:delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
