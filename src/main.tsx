import { i18nReady } from "./app/i18n";
import React from "react";
import ReactDOM from "react-dom/client";
import { CssBaseline, ThemeProvider } from "@mui/material";
import App from "./App";
import ClientApiBoundary from "./app/api/ClientApiBoundary";
import { theme } from "./app/theme";
import { CompanyProvider } from './features/companies/CompanyContext';

await i18nReady;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <CompanyProvider><ClientApiBoundary><App /></ClientApiBoundary></CompanyProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
