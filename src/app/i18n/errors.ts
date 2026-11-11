// Storage errors use stable codes; translation happens only in the interface.
export function getErrorKey(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    if (error.message === "LAST_VEHICLE_REQUIRED") return "errors:lastVehicle";
    if (error.message === "VEHICLE_REQUIRED") return "errors:vehicleRequired";
  }
  return fallback;
}
