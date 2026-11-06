import {
  Box,
  Card,
  CardContent,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";

import { Delete, Edit } from "@mui/icons-material";
import type { Client } from "./client.types";

interface ClientListProps {
  clients: Client[];
  onEdit: (client: Client) => void;
  onDelete: (client: Client) => void;
}

export default function ClientList({
  clients,
  onEdit,
  onDelete,
}: ClientListProps) {
  if (clients.length === 0) {
    return (
      <Typography color="text.secondary">
        Aucun client trouvé.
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
      {clients.map((client) => (
        <Card key={client.id} variant="outlined">
          <CardContent>
            <Stack
              direction="row"
              spacing={1}
              sx={{
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6">
                  {client.firstName} {client.lastName}
                </Typography>

                <Typography variant="body2">
                  {client.phone || "Aucun téléphone"}
                </Typography>

                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {client.email || "Aucun courriel"}
                </Typography>
              </Box>

              <Stack direction="row">
                <IconButton
                  aria-label="Modifier le client"
                  onClick={() => onEdit(client)}
                >
                  <Edit />
                </IconButton>

                <IconButton
                  color="error"
                  aria-label="Supprimer le client"
                  onClick={() => onDelete(client)}
                >
                  <Delete />
                </IconButton>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}
