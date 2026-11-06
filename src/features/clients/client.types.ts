import type { Vehicle } from "../vehicles/vehicle.types";

export interface Client {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  createdAt: string;
}

export type ClientInput = Pick<
  Client,
  "firstName" | "lastName" | "phone" | "email"
>;

export interface ClientWithVehicles extends Client {
  vehicles: Vehicle[];
}
