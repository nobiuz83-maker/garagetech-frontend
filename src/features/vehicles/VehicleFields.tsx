import { useTranslation } from "react-i18next";
/* eslint-disable react-refresh/only-export-components */
import { Stack, TextField } from "@mui/material";
import type { VehicleInput } from "./vehicle.types";

interface VehicleFieldsProps {
  value: VehicleInput;
  onChange: (value: VehicleInput) => void;
  showErrors?: boolean;
}

export const emptyVehicle: VehicleInput = {
  make: "",
  model: "",
  year: new Date().getFullYear(),
  vin: "",
  licensePlate: "",
};

export function isVehicleValid(vehicle: VehicleInput): boolean {
  return (
    vehicle.make.trim().length > 0 &&
    vehicle.model.trim().length > 0 &&
    Number.isInteger(vehicle.year) &&
    vehicle.year >= 1886 &&
    vehicle.year <= new Date().getFullYear() + 1
  );
}

export default function VehicleFields({
  value,
  onChange,
  showErrors = false,
}: VehicleFieldsProps) {
  const { t } = useTranslation();
  function change<Field extends keyof VehicleInput>(
    field: Field,
    fieldValue: VehicleInput[Field]
  ) {
    onChange({ ...value, [field]: fieldValue });
  }

  return (
    <Stack spacing={2}>
      <TextField
        label={t("vehicles:make")}
        required
        fullWidth
        slotProps={{ htmlInput: { maxLength: 255 } }}
        value={value.make}
        error={showErrors && !value.make.trim()}
        helperText={showErrors && !value.make.trim() ? t("validation:required") : undefined}
        onChange={(event) => change("make", event.target.value)}
      />

      <TextField
        label={t("vehicles:model")}
        required
        fullWidth
        slotProps={{ htmlInput: { maxLength: 255 } }}
        value={value.model}
        error={showErrors && !value.model.trim()}
        helperText={showErrors && !value.model.trim() ? t("validation:required") : undefined}
        onChange={(event) => change("model", event.target.value)}
      />

      <TextField
        label={t("vehicles:year")}
        required
        type="number"
        fullWidth
        value={value.year}
        error={
          showErrors &&
          (
            !Number.isInteger(value.year) ||
            value.year < 1886 ||
            value.year > new Date().getFullYear() + 1
          )
        }
        helperText={showErrors && (!Number.isInteger(value.year) || value.year < 1886 || value.year > new Date().getFullYear() + 1) ? t("validation:year", { min: 1886, max: new Date().getFullYear() + 1 }) : undefined}
        onChange={(event) =>
          change("year", Number(event.target.value))
        }
      />

      <TextField
        label={t("vehicles:vin")}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 255 } }}
        value={value.vin}
        onChange={(event) => change("vin", event.target.value)}
      />

      <TextField
        label={t("vehicles:licensePlate")}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 255 } }}
        value={value.licensePlate}
        onChange={(event) =>
          change("licensePlate", event.target.value)
        }
      />
    </Stack>
  );
}
