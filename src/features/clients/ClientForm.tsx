import { z } from "zod";
import AddressFields from "../addresses/AddressFields";
import { emptyAddress, normalizeAddress, validateAddress } from "../addresses/address.utils";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";

import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";

import { Add, Delete, Edit } from "@mui/icons-material";

import type { Client, ClientInput } from "./client.types";
import type { Vehicle, VehicleInput } from "../vehicles/vehicle.types";

import { getVehiclesByClient } from "../vehicles/vehicle.storage";

import VehicleFields, {
  emptyVehicle,
  isVehicleValid,
} from "../vehicles/VehicleFields";

export type VehicleDraft = VehicleInput & {
  id: string;
  isNew: boolean;
};

interface ClientFormProps {
  open: boolean;
  saving?: boolean;
  client: Client | null;
  onClose: () => void;
  onSave: (
    client: ClientInput,
    vehicles: VehicleDraft[]
  ) => void;
}

const emptyClient: ClientInput = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
};

export default function ClientForm({
  open,
  saving = false,
  client,
  onClose,
  onSave,
}: ClientFormProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<ClientInput>(emptyClient);
  const [vehicles, setVehicles] = useState<VehicleDraft[]>([]);
  const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleForm, setVehicleForm] =
    useState<VehicleInput>({ ...emptyVehicle });
  const [addressError, setAddressError] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [vehicleErrors, setVehicleErrors] = useState(false);

  useEffect(() => {
    if (!open) return;

    // Reset the form when the dialog opens or switches clients.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(
      client
        ? {
            firstName: client.firstName,
            lastName: client.lastName,
            phone: client.phone,
            email: client.email,
            address: client.address,
          }
        : { ...emptyClient }
    );

    const existingVehicles: Vehicle[] = client
      ? getVehiclesByClient(client.id)
      : [];

    setVehicles(
      existingVehicles.map((vehicle) => ({
        id: vehicle.id,
        isNew: false,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        vin: vehicle.vin,
        licensePlate: vehicle.licensePlate,
      }))
    );

    setShowErrors(false);
    setAddressError("");
    setVehicleErrors(false);
    setVehicleDialogOpen(false);
    setEditingVehicleId(null);
  }, [client, open]);

  function handleAddVehicle() {
    setEditingVehicleId(null);
    setVehicleForm({ ...emptyVehicle });
    setVehicleErrors(false);
    setVehicleDialogOpen(true);
  }

  function handleEditVehicle(vehicle: VehicleDraft) {
    setEditingVehicleId(vehicle.id);
    setVehicleForm({
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      vin: vehicle.vin,
      licensePlate: vehicle.licensePlate,
    });
    setVehicleErrors(false);
    setVehicleDialogOpen(true);
  }

  function handleSaveVehicle() {
    setVehicleErrors(true);

    if (!isVehicleValid(vehicleForm)) return;

    const cleanVehicle: VehicleInput = {
      ...vehicleForm,
      make: vehicleForm.make.trim(),
      model: vehicleForm.model.trim(),
      vin: vehicleForm.vin.trim(),
      licensePlate: vehicleForm.licensePlate.trim(),
    };

    if (editingVehicleId !== null) {
      setVehicles((previous) =>
        previous.map((vehicle) =>
          vehicle.id === editingVehicleId
            ? { ...vehicle, ...cleanVehicle }
            : vehicle
        )
      );
    } else {
      setVehicles((previous) => [
        ...previous,
        {
          ...cleanVehicle,
          id: crypto.randomUUID(),
          isNew: true,
        },
      ]);
    }

    setVehicleDialogOpen(false);
  }

  function handleDeleteVehicle(id: string) {
    setVehicles((previous) =>
      previous.filter((vehicle) => vehicle.id !== id)
    );
  }

  const emailIsValid = !form.email.trim() || z.email().safeParse(form.email.trim()).success;

  function handleSaveClient() {
    setShowErrors(true);
    try {
      validateAddress(form.address);
      setAddressError("");
    } catch (error) {
      setAddressError(error instanceof Error ? error.message : "addressInvalid");
      return;
    }

    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      vehicles.length === 0 ||
      !emailIsValid
    ) {
      return;
    }

    onSave(
      {
        ...(form.address ? { address: normalizeAddress(form.address) } : {}),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
      },
      vehicles
    );
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={saving ? undefined : onClose}
        fullWidth
        maxWidth="md"
        scroll="paper"
      >
        <DialogTitle>
          {client ? t("clients:edit") : t("clients:add")}
        </DialogTitle>

        <DialogContent dividers>
          <Stack spacing={3}>
            <Typography variant="h6">
              {t("clients:details")}
            </Typography>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, minmax(0, 1fr))",
                },
                gap: 2,
              }}
            >
              <TextField
                label={t("clients:firstName")}
                required
                fullWidth
                slotProps={{ htmlInput: { maxLength: 255 } }}
                value={form.firstName}
                error={showErrors && !form.firstName.trim()}
                helperText={showErrors && !form.firstName.trim() ? t("validation:required") : undefined}
                onChange={(event) =>
                  setForm({ ...form, firstName: event.target.value })
                }
              />

              <TextField
                label={t("clients:lastName")}
                required
                fullWidth
                slotProps={{ htmlInput: { maxLength: 255 } }}
                value={form.lastName}
                error={showErrors && !form.lastName.trim()}
                helperText={showErrors && !form.lastName.trim() ? t("validation:required") : undefined}
                onChange={(event) =>
                  setForm({ ...form, lastName: event.target.value })
                }
              />

              <TextField
                label={t("clients:phone")}
                fullWidth
                slotProps={{ htmlInput: { maxLength: 255 } }}
                value={form.phone}
                onChange={(event) =>
                  setForm({ ...form, phone: event.target.value })
                }
              />

              <TextField
                label={t("clients:email")}
                type="email"
                fullWidth
                slotProps={{ htmlInput: { maxLength: 255 } }}
                value={form.email}
                error={showErrors && !emailIsValid}
                helperText={showErrors && !emailIsValid ? t("validation:email") : undefined}
                onChange={(event) =>
                  setForm({ ...form, email: event.target.value })
                }
              />
            </Box>

            {addressError && <Alert severity="error">{t(`addresses:${addressError}`)}</Alert>}
            <AddressFields value={form.address ?? emptyAddress()} onChange={address => { setForm({ ...form, address }); setAddressError(""); }} />

            <Divider />

            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2}
              sx={{
                justifyContent: "space-between",
                alignItems: { xs: "stretch", sm: "center" },
              }}
            >
              <Typography variant="h6">
                {t("vehicles:count", { count: vehicles.length })}
              </Typography>

              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={handleAddVehicle}
              >
                {t("vehicles:add")}
              </Button>
            </Stack>

            {vehicles.length === 0 ? (
              <Alert severity="info">
                {t("clients:noVehicles")}
              </Alert>
            ) : (
              <TableContainer component={Paper} variant="outlined">
                <Table size="small" sx={{ minWidth: 580 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>{t("vehicles:make")}</TableCell>
                      <TableCell>{t("vehicles:model")}</TableCell>
                      <TableCell>{t("vehicles:year")}</TableCell>
                      <TableCell>{t("vehicles:plate")}</TableCell>
                      <TableCell align="right">{t("common:actions")}</TableCell>
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {vehicles.map((vehicle) => (
                      <TableRow key={vehicle.id}>
                        <TableCell>{vehicle.make}</TableCell>
                        <TableCell>{vehicle.model}</TableCell>
                        <TableCell>{vehicle.year}</TableCell>
                        <TableCell>{vehicle.licensePlate || "—"}</TableCell>
                        <TableCell align="right">
                          <IconButton
                            aria-label={t("vehicles:edit")}
                            onClick={() => handleEditVehicle(vehicle)}
                          >
                            <Edit fontSize="small" />
                          </IconButton>

                          <IconButton
                            color="error"
                            aria-label={t("vehicles:delete")}
                            onClick={() => handleDeleteVehicle(vehicle.id)}
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {showErrors && vehicles.length === 0 && (
              <Alert severity="error">
                {t("clients:vehicleRequired")}
              </Alert>
            )}
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} disabled={saving}>{t("common:cancel")}</Button>
          <Button variant="contained" onClick={handleSaveClient} disabled={saving}>
            {t("clients:save")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={vehicleDialogOpen}
        onClose={() => setVehicleDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {editingVehicleId
            ? t("vehicles:edit")
            : t("vehicles:add")}
        </DialogTitle>

        <DialogContent dividers>
          <VehicleFields
            value={vehicleForm}
            onChange={setVehicleForm}
            showErrors={vehicleErrors}
          />
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setVehicleDialogOpen(false)}>
            {t("common:cancel")}
          </Button>
          <Button variant="contained" onClick={handleSaveVehicle}>
            {t("vehicles:save")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
