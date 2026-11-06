export interface Vehicle {
  id: string;
  clientId: string;
  make: string;
  model: string;
  year: number;
  vin: string;
  licensePlate: string;
  createdAt: string;
}

export type VehicleInput = Pick<
  Vehicle,
  "make" | "model" | "year" | "vin" | "licensePlate"
>;
