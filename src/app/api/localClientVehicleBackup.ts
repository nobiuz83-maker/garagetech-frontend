import { ApiError } from "./httpClient";

const relatedStorageKeys = [
  "garagetech.appointments", "garagetech.interventions", "garagetech.inventory.v1", "garagetech.commercial.v1", "garagetech.accounting.v1",
] as const;

export interface LocalClientVehicleBackup {
  schemaVersion: 1;
  exportedAt: string;
  clients: unknown;
  vehicles: unknown;
  relatedLocalData: Record<string, string | null>;
}

export function readLocalClientVehicleBackup(): LocalClientVehicleBackup {
  try {
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      clients: JSON.parse(localStorage.getItem("garagetech.clients") ?? "[]") as unknown,
      vehicles: JSON.parse(localStorage.getItem("garagetech.vehicles") ?? "[]") as unknown,
      relatedLocalData: Object.fromEntries(relatedStorageKeys.map((key) => [key, localStorage.getItem(key)])),
    };
  } catch {
    throw new ApiError(0, "api:invalidLocalData");
  }
}

export function saveAndDownloadLocalBackup(backup = readLocalClientVehicleBackup()): string {
  const filename = `vicartech-clients-vehicles-${backup.exportedAt.replace(/[:.]/g, "-")}.json`;
  const content = JSON.stringify(backup, null, 2);
  try {
    localStorage.setItem(`garagetech.clientVehicleBackup.${backup.exportedAt}`, content);
    const downloadUrl = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const downloadLink = document.createElement("a");
    downloadLink.href = downloadUrl;
    downloadLink.download = filename;
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    // Allow the browser to start the download before releasing the object URL.
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1_000);
    return filename;
  } catch {
    throw new ApiError(0, "api:backupFailed");
  }
}
