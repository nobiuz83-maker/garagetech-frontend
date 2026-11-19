import type { ClientDocument } from "../../app/api/hybridData";
import type { Address } from "../addresses/address.types";
import type { Vehicle } from "../vehicles/vehicle.types";

export interface Client {
  data?: ClientDocument;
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
  "firstName" | "lastName" | "phone" | "email" | "address" | "data"
>;

export interface ClientWithVehicles extends Client {
  vehicles: Vehicle[];
}
