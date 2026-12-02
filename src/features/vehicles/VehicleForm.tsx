import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";

import type { Vehicle, VehicleInput } from "./vehicle.types";

import VehicleFields, {
  emptyVehicle,
  isVehicleValid,
} from "./VehicleFields";

interface VehicleFormProps {
  open: boolean;
  saving?: boolean;
  vehicle: Vehicle | null;
  error?: string;
  onClose: () => void;
  onSave: (input: VehicleInput) => void;
}

export default function VehicleForm({
  open,
  saving = false,
  vehicle,
  error,
  onClose,
  onSave,
}: VehicleFormProps) {
  const { t } = useTranslation();
  const [form, setForm] =
    useState<VehicleInput>(emptyVehicle);

  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!open) return;

    // Reset the form when the dialog opens or switches vehicles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(
      vehicle
        ? {
            make: vehicle.make,
            model: vehicle.model,
            year: vehicle.year,
            vin: vehicle.vin,
            licensePlate: vehicle.licensePlate,
          }
        : { ...emptyVehicle }
    );

    setShowErrors(false);
  }, [vehicle, open]);

  useEffect(() => {
    if (!showErrors) return;
    const firstInvalidField = document.querySelector<HTMLElement>(
      '[aria-invalid="true"]'
    );
    if (!firstInvalidField) return;
    firstInvalidField.scrollIntoView?.({ behavior: "smooth", block: "center" });
    firstInvalidField.focus({ preventScroll: true });
  }, [showErrors]);

  function handleSave() {
    setShowErrors(true);

    if (!isVehicleValid(form)) return;

    onSave({
      ...form,
      make: form.make.trim(),
      model: form.model.trim(),
      vin: form.vin.trim(),
      licensePlate: form.licensePlate.trim(),
    });
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>
        {vehicle ? t("vehicles:edit") : t("vehicles:add")}
      </DialogTitle>

      <DialogContent sx={{ pt: 2 }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t(error)}
          </Alert>
        )}
        <VehicleFields
          value={form}
          onChange={setForm}
          showErrors={showErrors}
        />
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} disabled={saving}>{t("common:cancel")}</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}>
          {t("common:save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
