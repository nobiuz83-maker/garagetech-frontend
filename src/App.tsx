import { RouterProvider } from "react-router-dom";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { enUS, frFR } from "@mui/material/locale";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { router } from "./app/router";
import { theme } from "./app/theme";

export default function App() {
  const { i18n } = useTranslation();
  // MUI provides French/English UI strings; regional data formatting stays Canadian.
  const localizedTheme = useMemo(
    () => createTheme(theme, i18n.resolvedLanguage === "en-CA" ? enUS : frFR),
    [i18n.resolvedLanguage],
  );
  return (
    <ThemeProvider theme={localizedTheme}>
      <RouterProvider router={router} />
    </ThemeProvider>
  );
}
