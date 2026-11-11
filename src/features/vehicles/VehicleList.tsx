import { useState } from "react";
import VehicleHistory from "./VehicleHistory";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Dialog, DialogTitle, DialogContent, DialogActions, Tab, Tabs,
  Card,
  CardContent,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";

import { Delete, DirectionsCar, Edit } from "@mui/icons-material";

import type { Vehicle } from "./vehicle.types";
import type { Client } from "../clients/client.types";

interface VehicleListProps {
  vehicles: Vehicle[];
  clients: Client[];
  onEdit: (vehicle: Vehicle) => void;
  onDelete: (vehicle: Vehicle) => void;
}

export default function VehicleList({
  vehicles,
  clients,
  onEdit,
  onDelete,
}: VehicleListProps) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<Vehicle | null>(null);
  const [tab, setTab] = useState(0);
  if (vehicles.length === 0) {
    return (
      <Typography color="text.secondary">
        {t("vehicles:empty")}
      </Typography>
    );
  }

  return (
    <>
    <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="md"><DialogTitle>{detail?.make} {detail?.model}</DialogTitle><Tabs value={tab} onChange={(_, value: number) => setTab(value)}><Tab label={t("service:details")} /><Tab label={t("service:history")} /></Tabs><DialogContent dividers>{detail && (tab === 1 ? <VehicleHistory vehicleId={detail.id} /> : <Typography>{detail.year} · {detail.licensePlate} · {detail.vin}</Typography>)}</DialogContent><DialogActions><Button onClick={() => setDetail(null)}>{t("common:close")}</Button></DialogActions></Dialog>
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, minmax(0, 1fr))",
          lg: "repeat(3, minmax(0, 1fr))",
        },
        gap: 2,
      }}
    >
      {vehicles.map((vehicle) => {
        const owner = clients.find(
          (client) => client.id === vehicle.clientId
        );

        return (
          <Card key={vehicle.id} variant="outlined">
            <CardContent>
              <Stack direction="row" spacing={2}>
                <DirectionsCar color="primary" />

                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography variant="h6">
                    {vehicle.make} {vehicle.model}
                  </Typography>

                  <Typography variant="body2">
                    {t("vehicles:yearValue", { year: vehicle.year })}
                  </Typography>

                  <Typography variant="body2">
                    {t("vehicles:plateValue", { plate: vehicle.licensePlate || "—" })}
                  </Typography>

                  <Typography
                    variant="body2"
                    sx={{ overflowWrap: "anywhere" }}
                  >
                    {t("vehicles:vinValue", { vin: vehicle.vin || "—" })}
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 1 }}
                  >
                    {t("vehicles:ownerValue", { name: owner ? `${owner.firstName} ${owner.lastName}` : t("vehicles:unknownOwner") })}
                  </Typography>
                </Box>

                <Stack>
                  <Button onClick={() => { setDetail(vehicle); setTab(1); }}>{t("service:history")}</Button>
                  <IconButton
                    aria-label={t("vehicles:edit")}
                    onClick={() => onEdit(vehicle)}
                  >
                    <Edit />
                  </IconButton>

                  <IconButton
                    color="error"
                    aria-label={t("vehicles:delete")}
                    onClick={() => onDelete(vehicle)}
                  >
                    <Delete />
                  </IconButton>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        );
      })}
    </Box>
    </>
  );
}
