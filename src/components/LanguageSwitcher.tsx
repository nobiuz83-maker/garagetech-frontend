import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useTranslation } from "react-i18next";
import { languages, type Language } from "../app/i18n";

export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={i18n.resolvedLanguage}
      aria-label={t("common:language")}
      onChange={(_, language: Language | null) => {
        if (language) void i18n.changeLanguage(language);
      }}
      sx={{ flexShrink: 0, bgcolor: "background.paper" }}
    >
      {languages.map((language) => (
        <ToggleButton key={language} value={language} lang={language}
          aria-label={t(language === "fr-CA" ? "common:languageFrench" : "common:languageEnglish")}>
          {language === "fr-CA" ? "FR" : "EN"}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
