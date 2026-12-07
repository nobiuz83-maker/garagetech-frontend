import AccountingPage from "../features/accounting/AccountingPage";
import CommercialPage from "../features/commercial/CommercialPage";
import ProductsPage from "../features/products/ProductsPage";
import SuppliersPage from "../features/suppliers/SuppliersPage";
import PurchasesPage from "../features/purchases/PurchasesPage";
import InventoryPage from "../features/inventory/InventoryPage";
import SettingsPage from "../features/settings/SettingsPage";
import AppointmentsPage from "../features/appointments/AppointmentsPage";
import { createBrowserRouter } from "react-router-dom";
import AppLayout from "../components/layout/AppLayout";
import DashboardPage from "../features/dashboard/DashboardPage";
import ClientsPage from "../features/clients/ClientsPage";
import VehiclesPage from "../features/vehicles/VehiclesPage";
import InterventionsPage from "../features/interventions/InterventionsPage";
import PublicAppointmentCancellationPage from "../features/appointments/PublicAppointmentCancellationPage";
import CompanyWorkspace from "../features/companies/CompanyWorkspace";
import ProfilePage from "../features/profile/ProfilePage";

export const router = createBrowserRouter([
  { path: "/cancel-appointment/:token", element: <PublicAppointmentCancellationPage /> },
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { path: "accounting", element: <AccountingPage /> },
      { path: "estimates", element: <CommercialPage key="estimate" kind="estimate" /> },
      { path: "work-orders", element: <CommercialPage key="workOrder" kind="workOrder" /> },
      { path: "invoices", element: <CommercialPage key="invoice" kind="invoice" /> },
      { path: "payments", element: <CommercialPage key="payments" kind="payments" /> },
      { index: true, element: <DashboardPage /> },
      { path: "products", element: <ProductsPage /> },
      { path: "suppliers", element: <SuppliersPage /> },
      { path: "purchases", element: <PurchasesPage /> },
      { path: "inventory", element: <InventoryPage /> },
      { path: "inventory/reports", element: <InventoryPage initialTab={4} /> },
      { path: "clients", element: <ClientsPage /> },
      { path: "vehicles", element: <VehiclesPage /> },
      { path: "appointments", element: <AppointmentsPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "companies", element: <CompanyWorkspace /> },
      { path: "profile", element: <ProfilePage /> },
      { path: "interventions", element: <InterventionsPage /> },
      { path: "interventions/:interventionId/edit", element: <InterventionsPage /> },
    ],
  },
]);
