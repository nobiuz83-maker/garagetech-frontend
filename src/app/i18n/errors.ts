import { ApiError } from "../api/httpClient";
// Storage errors use stable codes; translation happens only in the interface.
export function getErrorKey(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.translationKey;
  if (error instanceof Error) {
    if (error.message === "LOCAL_HISTORY_REFERENCED") return "api:historyReferenced";
    if (error.message === "LOCAL_REFERENCES_INVALID") return "api:invalidReferences";
    if (error.message === "LAST_VEHICLE_REQUIRED") return "errors:lastVehicle";
    if (error.message === "VEHICLE_REQUIRED") return "errors:vehicleRequired";
  }
  return fallback;
}
