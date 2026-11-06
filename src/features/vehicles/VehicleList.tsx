import {
  Box,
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
  if (vehicles.length === 0) {
    return (
      <Typography color="text.secondary">
        Aucun véhicule trouvé.
      </Typography>
    );
  }

  return (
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
                    Année : {vehicle.year}
                  </Typography>

                  <Typography variant="body2">
                    Plaque : {vehicle.licensePlate || "—"}
                  </Typography>

                  <Typography
                    variant="body2"
                    sx={{ overflowWrap: "anywhere" }}
                  >
                    VIN : {vehicle.vin || "—"}
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 1 }}
                  >
                    Propriétaire :{" "}
                    {owner
                      ? `${owner.firstName} ${owner.lastName}`
                      : "Inconnu"}
                  </Typography>
                </Box>

                <Stack>
                  <IconButton
                    aria-label="Modifier le véhicule"
                    onClick={() => onEdit(vehicle)}
                  >
                    <Edit />
                  </IconButton>

                  <IconButton
                    color="error"
                    aria-label="Supprimer le véhicule"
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
  );
}
