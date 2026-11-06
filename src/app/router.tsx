import { createBrowserRouter } from "react-router-dom";
import AppLayout from "../components/layout/AppLayout";
import DashboardPage from "../features/dashboard/DashboardPage";
import ClientsPage from "../features/clients/ClientsPage";
import VehiclesPage from "../features/vehicles/VehiclesPage";
import InterventionsPage from "../features/interventions/InterventionsPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "clients", element: <ClientsPage /> },
      { path: "vehicles", element: <VehiclesPage /> },
      { path: "interventions", element: <InterventionsPage /> },
    ],
  },
]);
