import type { Address } from "../addresses/address.types";
import type { Vehicle } from "../vehicles/vehicle.types";

export interface Client {
  address?: Address;
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  createdAt: string;
}

export type ClientInput = Pick<
  Client,
  "firstName" | "lastName" | "phone" | "email" | "address"
>;

export interface ClientWithVehicles extends Client {
  vehicles: Vehicle[];
}
