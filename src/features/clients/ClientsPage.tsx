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
  const [clients, setClients] = useState<Client[]>(getClients);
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

  function handleSave(
    input: ClientInput,
    vehicles: VehicleDraft[]
  ) {
    try {
      if (vehicles.length === 0) {
        throw new Error(
          "Le client doit posséder au moins un véhicule."
        );
      }

      if (selectedClient) {
        const clientId = selectedClient.id;
        const existingVehicles = getVehiclesByClient(clientId);

        for (const vehicle of vehicles) {
          if (vehicle.isNew) {
            addVehicle(clientId, vehicle);
          } else {
            updateVehicle(vehicle.id, vehicle);
          }
        }

        for (const existing of existingVehicles) {
          const stillPresent = vehicles.some(
            (vehicle) =>
              !vehicle.isNew &&
              vehicle.id === existing.id
          );

          if (!stillPresent) {
            deleteVehicle(existing.id);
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
      alert(
        error instanceof Error
          ? error.message
          : "Erreur lors de l'enregistrement."
      );
    }
  }

  function handleDelete() {
    if (!clientToDelete) return;

    deleteClient(clientToDelete.id);
    refreshClients();
    setClientToDelete(null);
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
          Gestion des clients
        </Typography>

        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={handleAdd}
        >
          Ajouter un client
        </Button>
      </Stack>

      {clientsWithoutVehicles.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Ces clients n'ont pas encore de véhicule :{" "}
          {clientsWithoutVehicles
            .map((client) => `${client.firstName} ${client.lastName}`)
            .join(", ")}
          . Ajoutez-leur un véhicule depuis la page Véhicules.
        </Alert>
      )}

      <TextField
        label="Rechercher un client"
        placeholder="Nom, téléphone ou courriel"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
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
        />
      )}

      <Dialog
        open={clientToDelete !== null}
        onClose={() => setClientToDelete(null)}
      >
        <DialogTitle>Supprimer le client ?</DialogTitle>

        <DialogContent>
          <DialogContentText>
            Voulez-vous vraiment supprimer{" "}
            {clientToDelete?.firstName}{" "}
            {clientToDelete?.lastName} ?
          </DialogContentText>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setClientToDelete(null)}>
            Annuler
          </Button>

          <Button color="error" onClick={handleDelete}>
            Supprimer
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
