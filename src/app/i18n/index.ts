import i18n from "i18next";
import { initReactI18next } from "react-i18next";

export const LANGUAGE_STORAGE_KEY = "garagetech.language";
export const languages = ["fr-CA", "en-CA"] as const;
export type Language = (typeof languages)[number];

export function restoreLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return saved === "en-CA" ? "en-CA" : "fr-CA";
  } catch {
    return "fr-CA";
  }
}

const files = import.meta.glob("./locales/*/*.json", {
  eager: true,
  import: "default",
});
const resources: Record<string, Record<string, Record<string, string>>> = {};
for (const [path, data] of Object.entries(files)) {
  const [, language, namespace] = path.match(/locales\/([^/]+)\/([^/]+)\.json$/)!;
  resources[language] ??= {};
  resources[language][namespace] = data as Record<string, string>;
}

function synchronizeLanguage(language: string) {
  document.documentElement.lang = language;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The interface remains usable when browser storage is unavailable.
  }
}

i18n.on("languageChanged", synchronizeLanguage);
export const i18nReady = i18n.use(initReactI18next).init({
  resources,
  lng: restoreLanguage(),
  supportedLngs: [...languages],
  fallbackLng: "fr-CA",
  load: "currentOnly",
  defaultNS: "common",
  interpolation: { escapeValue: false },
});

export default i18n;
