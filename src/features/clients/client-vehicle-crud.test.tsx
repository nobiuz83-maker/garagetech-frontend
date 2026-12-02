// @vitest-environment jsdom
import { createTestStorage } from "../../test/storage";
import "../../app/i18n";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@mui/icons-material", () => ({
  Add: () => null,
  Delete: () => null,
  DirectionsCar: () => null,
  Edit: () => null,
}));

import ClientsPage from "./ClientsPage";
import {
  addClient,
  getClients,
} from "./client.storage";
import VehiclesPage from "../vehicles/VehiclesPage";
import VehicleForm from "../vehicles/VehicleForm";
import {
  addVehicle,
  getVehicles,
  getVehiclesByClient,
  deleteVehicle,
} from "../vehicles/vehicle.storage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal("localStorage", createTestStorage());
  localStorage.clear();

  let id = 0;
  vi.stubGlobal("crypto", {
    randomUUID: vi.fn(() => `test-id-${++id}`),
  });
});

async function openEmptyClientForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole("button", { name: "Ajouter un client" })
  );
  await user.type(await screen.findByLabelText(/Prénom/), "Ada");
  await user.type(await screen.findByLabelText(/Nom/), "Lovelace");
  await user.click(
    screen.getByRole("button", { name: "Enregistrer le client" })
  );
}

function getCardContaining(text: string): HTMLElement {
  const card = screen.getByText(text).closest<HTMLElement>(".MuiCard-root");

  if (!card) {
    throw new Error(`Could not find a card containing "${text}".`);
  }

  return card;
}

describe("client and vehicle CRUD", () => {
  it("shows independent vehicle field errors together and focuses the first invalid field", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<VehicleForm open vehicle={null} onClose={vi.fn()} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    const makeField = await screen.findByLabelText(/Marque/);
    expect(makeField.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText(/Modèle/).getAttribute("aria-invalid")).toBe("true");
    expect(makeField).toBe(document.activeElement);
    await user.type(makeField, "Toyota");
    expect(makeField.getAttribute("aria-invalid")).toBe("false");
    await user.type(screen.getByLabelText(/Modèle/), "Corolla");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ make: "Toyota", model: "Corolla" }));
  });

  it("protects each client's last vehicle even when another client owns vehicles", () => {
    const vehicleInput = { make: "Toyota", model: "Corolla", year: 2020, vin: "", licensePlate: "" };
    const firstClient = addClient({ firstName: "Marie", lastName: "Roy", phone: "", email: "" }, vehicleInput);
    addClient({ firstName: "Ada", lastName: "Lovelace", phone: "", email: "" }, vehicleInput);
    const [firstVehicle] = getVehiclesByClient(firstClient.id);
    expect(() => deleteVehicle(firstVehicle.id)).toThrow("LAST_VEHICLE_REQUIRED");
    expect(getVehicles()).toHaveLength(2);
  });


  it("creates a client with a first vehicle and rejects a client without one", async () => {
    const user = userEvent.setup();
    const clientsView = render(<ClientsPage />);

    await openEmptyClientForm(user);
    expect(
      await screen.findByText(/Au moins un véhicule est obligatoire/)
    ).toBeTruthy();
    expect(getClients()).toHaveLength(0);

    await user.click(
      screen.getByRole("button", { name: "Ajouter un véhicule" })
    );
    await user.type(await screen.findByLabelText(/Marque/), "Honda");
    await user.type(await screen.findByLabelText(/Modèle/), "Civic");
    await user.type(
      await screen.findByLabelText(/Plaque d'immatriculation/),
      "ABC123"
    );
    await user.click(
      screen.getByRole("button", { name: "Enregistrer le véhicule" })
    );
    await user.click(
      await screen.findByRole("button", { name: "Enregistrer le client" })
    );

    expect(await screen.findByText("Ada Lovelace")).toBeTruthy();
    expect(getClients()).toHaveLength(1);
    expect(getVehiclesByClient(getClients()[0].id)).toMatchObject([
      { make: "Honda", model: "Civic", licensePlate: "ABC123" },
    ]);

    clientsView.unmount();
    render(<VehiclesPage />);
    expect(await screen.findByText("Honda Civic")).toBeTruthy();
    expect(screen.getByText(/Propriétaire : Ada Lovelace/)).toBeTruthy();
  });

  it("shows created and persisted vehicles on the Vehicles page, and handles vehicle CRUD rules", async () => {
    const user = userEvent.setup();
    const client = addClient(
      {
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "",
        email: "",
      },
      {
        make: "Honda",
        model: "Civic",
        year: new Date().getFullYear(),
        vin: "",
        licensePlate: "ABC123",
      }
    );

    const firstView = render(<VehiclesPage />);
    expect(await screen.findByText("Honda Civic")).toBeTruthy();
    expect(screen.getByText(/Propriétaire : Ada Lovelace/)).toBeTruthy();
    firstView.unmount();

    render(<VehiclesPage />);
    await user.click(
      screen.getByRole("button", { name: "Ajouter un véhicule" })
    );
    await user.click(screen.getByRole("combobox", { name: "Client" }));
    await user.click(
      await screen.findByRole("option", { name: "Ada Lovelace" })
    );
    await user.click(screen.getByRole("button", { name: "Continuer" }));

    await user.type(await screen.findByLabelText(/Marque/), "Toyota");
    await user.type(await screen.findByLabelText(/Modèle/), "Corolla");
    await user.type(
      await screen.findByLabelText(/Plaque d'immatriculation/),
      "XYZ789"
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Toyota Corolla")).toBeTruthy();
    expect(getVehiclesByClient(client.id)).toHaveLength(2);

    await user.click(
      within(getCardContaining("Toyota Corolla")).getByLabelText(
        "Modifier le véhicule"
      )
    );
    const modelField = await screen.findByLabelText(/Modèle/);
    await user.clear(modelField);
    await user.type(modelField, "Corolla Cross");
    const plateField = await screen.findByLabelText(
      /Plaque d'immatriculation/
    );
    await user.clear(plateField);
    await user.type(plateField, "NEW789");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Toyota Corolla Cross")).toBeTruthy();
    expect(getVehiclesByClient(client.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          make: "Toyota",
          model: "Corolla Cross",
          licensePlate: "NEW789",
        }),
      ])
    );

    await user.click(
      within(getCardContaining("Toyota Corolla Cross")).getByLabelText(
        "Supprimer le véhicule"
      )
    );
    await user.click(
      await screen.findByRole("button", { name: "Supprimer" })
    );
    expect(await screen.findByText("Honda Civic")).toBeTruthy();
    expect(getVehiclesByClient(client.id)).toHaveLength(1);

    await user.click(
      within(getCardContaining("Honda Civic")).getByLabelText(
        "Supprimer le véhicule"
      )
    );
    await user.click(
      await screen.findByRole("button", { name: "Supprimer" })
    );

    expect(
      await screen.findByText(
        "Impossible de supprimer le dernier véhicule du client."
      )
    ).toBeTruthy();
    expect(getVehiclesByClient(client.id)).toHaveLength(1);
    expect(getVehicles()).toHaveLength(1);
  });

  it("deletes a client and all of the client's vehicles", async () => {
    const user = userEvent.setup();
    addClient(
      {
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "",
        email: "",
      },
      {
        make: "Honda",
        model: "Civic",
        year: new Date().getFullYear(),
        vin: "",
        licensePlate: "",
      }
    );
    render(<ClientsPage />);
    await user.click(
      within(getCardContaining("Ada Lovelace")).getByLabelText(
        "Supprimer le client"
      )
    );
    await user.click(
      await screen.findByRole("button", { name: "Supprimer" })
    );

    expect(await screen.findByText("Aucun client trouvé.")).toBeTruthy();
    expect(getClients()).toHaveLength(0);
    expect(getVehicles()).toHaveLength(0);
  });

  it("adds, edits, and removes vehicles from the client form while preserving existing vehicle ids", async () => {
    const user = userEvent.setup();
    const client = addClient(
      {
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "",
        email: "",
      },
      {
          make: "Honda",
          model: "Civic",
          year: new Date().getFullYear(),
          vin: "",
          licensePlate: "ABC123",
      }
    );
    addVehicle(client.id, {
          make: "Toyota",
          model: "Corolla",
          year: new Date().getFullYear(),
          vin: "",
          licensePlate: "XYZ789",
    });
    const originalVehicles = getVehiclesByClient(client.id);

    render(<ClientsPage />);
    await user.click(
      within(getCardContaining("Ada Lovelace")).getByLabelText(
        "Modifier le client"
      )
    );
    const secondVehicleRow = screen.getByRole("row", {
      name: /Toyota Corolla/,
    });
    await user.click(
      within(secondVehicleRow).getByLabelText("Modifier le véhicule")
    );
    const modelField = await screen.findByLabelText(/Modèle/);
    await user.clear(modelField);
    await user.type(modelField, "Corolla Cross");
    await user.click(
      screen.getByRole("button", { name: "Enregistrer le véhicule" })
    );

    await user.click(
      await screen.findByRole("button", { name: "Ajouter un véhicule" })
    );
    await user.type(await screen.findByLabelText(/Marque/), "Subaru");
    await user.type(await screen.findByLabelText(/Modèle/), "Impreza");
    await user.type(
      await screen.findByLabelText(/Plaque d'immatriculation/),
      "SUB123"
    );
    await user.click(
      screen.getByRole("button", { name: "Enregistrer le véhicule" })
    );

    const updatedSecondVehicleRow = await screen.findByRole("row", {
      name: /Toyota Corolla Cross/,
    });
    await user.click(
      within(updatedSecondVehicleRow).getByLabelText("Supprimer le véhicule")
    );
    await user.click(
      screen.getByRole("button", { name: "Enregistrer le client" })
    );

    const savedVehicles = getVehiclesByClient(client.id);
    expect(savedVehicles).toHaveLength(2);
    expect(savedVehicles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: originalVehicles[0].id,
          make: "Honda",
          model: "Civic",
        }),
        expect.objectContaining({
          make: "Subaru",
          model: "Impreza",
          licensePlate: "SUB123",
        }),
      ])
    );
    expect(
      savedVehicles.some((vehicle) => vehicle.id === originalVehicles[1].id)
    ).toBe(false);
  });

  it("keeps client and vehicle forms usable at a phone-sized viewport", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 375,
    });
    const user = userEvent.setup();
    const client = addClient(
      {
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "",
        email: "",
      },
      {
        make: "Honda",
        model: "Civic",
        year: new Date().getFullYear(),
        vin: "",
        licensePlate: "",
      }
    );

    render(<ClientsPage />);
    await user.click(
      within(getCardContaining("Ada Lovelace")).getByLabelText(
        "Modifier le client"
      )
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Courriel")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Annuler" }));

    cleanup();
    render(<VehiclesPage />);
    await user.click(
      within(getCardContaining("Honda Civic")).getByLabelText(
        "Modifier le véhicule"
      )
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Plaque d'immatriculation")).toBeTruthy();
    expect(getVehiclesByClient(client.id)).toHaveLength(1);
  });
});
