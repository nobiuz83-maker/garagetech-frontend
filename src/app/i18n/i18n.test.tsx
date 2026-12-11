// @vitest-environment jsdom
import { createTestStorage } from "../../test/storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import i18n, { i18nReady, LANGUAGE_STORAGE_KEY, restoreLanguage } from "./index";
import { formatCurrency, formatDate, formatNumber } from "./formatters";
import LanguageSwitcher from "../../components/LanguageSwitcher";
import AppLayout from "../../components/layout/AppLayout";
import DashboardPage from "../../features/dashboard/DashboardPage";
import ClientsPage from "../../features/clients/ClientsPage";
import VehiclesPage from "../../features/vehicles/VehiclesPage";
import { addClient } from "../../features/clients/client.storage";
import InterventionsPage from "../../features/interventions/InterventionsPage";
import { CompanyProvider } from "../../features/companies/CompanyContext";

beforeEach(async () => {
  await i18nReady;
  vi.stubGlobal("localStorage", createTestStorage());
  localStorage.clear();
  await i18n.changeLanguage("fr-CA");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Canadian bilingual interface", () => {
  it("switches immediately, persists and restores the selection, and updates the document language", async () => {
    expect(restoreLanguage()).toBe("fr-CA");
    render(<><LanguageSwitcher /><DashboardPage /></>);
    expect(screen.getByText("Vue d'ensemble")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Anglais" }));
    expect(screen.getByText("Overview")).toBeTruthy();
    expect(document.documentElement.lang).toBe("en-CA");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en-CA");
    expect(restoreLanguage()).toBe("en-CA");
    await i18n.changeLanguage("fr-CA");
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "en-CA");
    await i18n.changeLanguage(restoreLanguage());
    expect(i18n.resolvedLanguage).toBe("en-CA");
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "invalid");
    expect(restoreLanguage()).toBe("fr-CA");
  });

  for (const language of ["fr-CA", "en-CA"]) {
    it(`renders all pages and navigation in ${language}`, async () => {
      await i18n.changeLanguage(language);
      render(<CompanyProvider><MemoryRouter><AppLayout /><DashboardPage /><ClientsPage /><VehiclesPage /><InterventionsPage /></MemoryRouter></CompanyProvider>);
      for (const key of ["dashboard:title", "clients:title", "vehicles:title", "interventions:title"]) {
        expect(screen.getByText(i18n.t(key))).toBeTruthy();
      }
      expect(screen.getAllByText(i18n.t("navigation:clients")).length).toBeGreaterThan(0);
      expect(i18n.t("vehicles:count", { count: 1 })).toContain(language === "fr-CA" ? "Véhicule (1)" : "Vehicle (1)");
      expect(i18n.t("vehicles:count", { count: 2 })).toContain(language === "fr-CA" ? "Véhicules (2)" : "Vehicles (2)");
      expect(formatNumber(1234.5)).toBe(new Intl.NumberFormat(language).format(1234.5));
      expect(formatCurrency(25)).toBe(new Intl.NumberFormat(language, { style: "currency", currency: "CAD" }).format(25));
      const date = new Date(2026, 10, 6);
      expect(formatDate(date)).toBe(new Intl.DateTimeFormat(language).format(date));
    });
  }

  it("keeps a client draft unchanged when switching languages", async () => {
    render(<><LanguageSwitcher /><ClientsPage /></>);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ajouter un client" }));
    await user.type(screen.getByLabelText(/Prénom/), "Émilie");
    // A language change from the toolbar uses this same i18n instance, even while a modal is open.
    await act(() => i18n.changeLanguage("en-CA"));
    expect((screen.getByLabelText(/First name/) as HTMLInputElement).value).toBe("Émilie");
    expect(screen.getByRole("button", { name: "Save client" })).toBeTruthy();
  });

  it("translates an existing business error without changing vehicle data", async () => {
    addClient({ firstName: "Émilie", lastName: "Roy", phone: "", email: "" },
      { make: "Honda", model: "Civic", year: 2024, vin: "VIN-ABC", licensePlate: "QC-123" });
    render(<VehiclesPage />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Supprimer le véhicule" }));
    await user.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(screen.getByText("Impossible de supprimer le dernier véhicule du client.")).toBeTruthy();
    const before = localStorage.getItem("garagetech.vehicles");
    await act(() => i18n.changeLanguage("en-CA"));
    expect(screen.getByText("The client's last vehicle cannot be deleted.")).toBeTruthy();
    expect(screen.getByText("VIN: VIN-ABC")).toBeTruthy();
    expect(screen.getByText("Plate: QC-123")).toBeTruthy();
    expect(localStorage.getItem("garagetech.vehicles")).toBe(before);
  });

  it("falls back to French when storage is blocked and still changes language", async () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(restoreLanguage()).toBe("fr-CA");
    await i18n.changeLanguage("en-CA");
    expect(document.documentElement.lang).toBe("en-CA");
  });

  it("provides matching nonempty keys for every namespace in both languages", () => {
    const french = i18n.getDataByLanguage("fr-CA")!;
    const english = i18n.getDataByLanguage("en-CA")!;
    expect(Object.keys(french).sort()).toEqual(Object.keys(english).sort());
    for (const namespace of Object.keys(french)) {
      expect(Object.keys(french[namespace]).sort()).toEqual(Object.keys(english[namespace]).sort());
      for (const key of Object.keys(french[namespace])) {
        expect(english[namespace][key]).toBeTruthy();
      }
    }
  });
});
