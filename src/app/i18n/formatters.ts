import { getSettings } from "../../features/settings/settings.storage";
import i18n from "./index";

function locale() {
  return i18n.resolvedLanguage === "en-CA" ? "en-CA" : "fr-CA";
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(locale(), options).format(value);
}

export function formatCurrency(value: number, currency = "CAD") {
  return formatNumber(value, { style: "currency", currency });
}

export function formatDate(value: Date | string | number, options?: Intl.DateTimeFormatOptions) {
  let defaults: Intl.DateTimeFormatOptions | undefined;
  try { if (!options && getSettings().preferences.dateFormat === "long") defaults = { dateStyle: "long" }; } catch { /* Existing pages remain readable if settings storage is unavailable. */ }
  return new Intl.DateTimeFormat(locale(), options ?? defaults).format(new Date(value));
}
