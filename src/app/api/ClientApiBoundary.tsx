import { refreshAppointmentSnapshot } from '../../features/appointments/appointment.repository';
import { clearAppointmentSnapshot, isAppointmentApiEnabled } from '../../features/appointments/appointment.snapshot';
import { ClientApiToolbarContext } from "./clientApiToolbarContext";
import ClientApiToolbar from "./ClientApiToolbar";
import { getErrorKey } from "../i18n/errors";
import { saveAndDownloadLocalBackup } from "./localClientVehicleBackup";
import { focusFirstInvalidField, mapApiValidationErrors } from "../forms/fieldValidation";
import type { ClientVehicleImportReport } from "../../features/clients/client.repository";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { ApiError, loadCurrentUser, login, logout, subscribeToSessionExpiration, verifySession } from "./httpClient";
import { isClientApiEnabled, replaceClientVehicleSnapshot } from "./clientVehicleSnapshot";
import { importLocalClientsAndVehicles, refreshClientVehicleSnapshot } from "../../features/clients/client.repository";
import { loadApiCatalogOverrides } from '../../features/catalog/catalog.repository';
import { clearServerCatalogOverrides, replaceServerCatalogOverrides } from '../../features/catalog/catalog.storage';
import { useCompanyContext } from "../../features/companies/useCompanyContext";

export default function ClientApiBoundary({ children }: { children: ReactNode }) {
  if (!isClientApiEnabled) return children;
  return <ConnectedClientApp>{children}</ConnectedClientApp>;
}

function ConnectedClientApp({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { activeCompany, loadAccessibleCompanies, clear: clearCompanyContext } = useCompanyContext();
  const authenticatedSession = useRef(false);
  const [status, setStatus] = useState<"loading" | "login" | "ready" | "error" | "authenticated-error">("loading");
  const [errorKey, setErrorKey] = useState("");
  const [noticeKey, setNoticeKey] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<ClientVehicleImportReport | null>(null);
  const [loginSubmitted, setLoginSubmitted] = useState(false);
  const [loginFieldErrors, setLoginFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (loginSubmitted && Object.keys(loginFieldErrors).length) focusFirstInvalidField();
  }, [loginSubmitted, loginFieldErrors]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToSessionExpiration(() => {
      if (!authenticatedSession.current) return;
      authenticatedSession.current = false;
      clearCompanyContext();
      clearAppointmentSnapshot();
      clearServerCatalogOverrides();
      replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
      setPassword("");
      setImportReport(null);
      setErrorKey("api:sessionExpired");
      setStatus("login");
    });
    verifySession().then(async () => {
      if (!active) return;
      authenticatedSession.current = true;
      const currentUser = await loadCurrentUser();
      if (!active) return;
      await loadAccessibleCompanies(currentUser.id);
    }).then(() => {
      if (active) setStatus("ready");
    }).catch((error: unknown) => {
      if (!active) return;
      const authenticationRequired = error instanceof ApiError && error.status === 401;
      setStatus(authenticationRequired ? "login" : authenticatedSession.current ? "authenticated-error" : "error");
      setErrorKey(authenticationRequired
        ? error.translationKey === "api:sessionExpired" ? "api:sessionExpired" : ""
        : getErrorKey(error, "api:requestFailed"));
    });
    return () => { active = false; unsubscribe(); };
  }, [clearCompanyContext, loadAccessibleCompanies]);

  const activeCompanyId = activeCompany?.id ?? null;

  useEffect(() => {
    if (status !== "ready" || activeCompanyId === null) {
      replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
      clearAppointmentSnapshot();
      clearServerCatalogOverrides();
      return;
    }

    let active = true;
    void (async () => {
      try {
        const catalogOverrides = await loadApiCatalogOverrides();
        replaceServerCatalogOverrides(activeCompanyId, catalogOverrides);
        await refreshClientVehicleSnapshot();
        if (isAppointmentApiEnabled) await refreshAppointmentSnapshot();
        if (active) {
          setLoadedCompanyId(activeCompanyId);
          setRevision((previousRevision) => previousRevision + 1);
        }
      } catch (error) {
        if (active) setErrorKey(getErrorKey(error, "api:requestFailed"));
      }
    })();

    return () => { active = false; };
  }, [activeCompanyId, status]);

  async function runOperation(operation: () => Promise<void>) {
    setBusy(true);
    setErrorKey("");
    setNoticeKey("");
    try {
      await operation();
    } catch (error) {
      const mappedLoginErrors = status === "login" ? mapApiValidationErrors(error, ["email", "password"]) : {};
      setLoginFieldErrors(mappedLoginErrors);
      setErrorKey(Object.keys(mappedLoginErrors).length ? "" : getErrorKey(error, "api:requestFailed"));
      if (error instanceof ApiError && error.status === 401) {
        authenticatedSession.current = false;
        clearCompanyContext();
        clearAppointmentSnapshot();
        clearServerCatalogOverrides();
        replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
        setStatus("login");
      } else if (authenticatedSession.current && status !== "ready") {
        setStatus("authenticated-error");
      }
    } finally {
      setBusy(false);
    }
  }

  function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginSubmitted(true);
    const localErrors = {
      email: !email.trim() ? "validation:required" : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? undefined : "validation:email",
      password: password ? undefined : "validation:required",
    };
    const errors = Object.fromEntries(Object.entries(localErrors).filter((entry): entry is [string, string] => Boolean(entry[1])));
    if (Object.keys(errors).length) {
      setLoginFieldErrors(errors);
      return;
    }
    void runOperation(async () => {
      await login(email, password);
      authenticatedSession.current = true;
      setPassword("");
      const currentUser = await loadCurrentUser();
      await loadAccessibleCompanies(currentUser.id);
      setStatus("ready");
    });
  }

  if (status === "loading") return <Box sx={{ p: 4 }}><CircularProgress aria-label={t("api:loading")} /></Box>;

  const controlPanel = <Stack spacing={2} sx={{ mb: 2, p: 2, minWidth: 0, overflowWrap: "anywhere" }}>
      {errorKey && <Alert severity="error">{t(errorKey)}</Alert>}
      {noticeKey && <Alert severity="success">{t(noticeKey)}</Alert>}
      {importReport && <Alert severity="info">{t("api:importReport", { ...importReport })}</Alert>}
      {status === "login" ? <Box component="form" noValidate onSubmit={handleLogin} sx={{ maxWidth: 420, mx: "auto" }}>
        <Stack spacing={2}>
          <Typography variant="h5">{t("api:loginTitle")}</Typography>
          <TextField label={t("clients:email")} type="email" autoComplete="username" required error={loginSubmitted && !!loginFieldErrors.email} helperText={loginSubmitted && loginFieldErrors.email ? t(loginFieldErrors.email) : undefined} value={email} onChange={(event) => { setEmail(event.target.value); setLoginFieldErrors(current => ({ ...current, email: "" })); }} />
          <TextField label={t("api:password")} type="password" autoComplete="current-password" required error={loginSubmitted && !!loginFieldErrors.password} helperText={loginSubmitted && loginFieldErrors.password ? t(loginFieldErrors.password) : undefined} value={password} onChange={(event) => { setPassword(event.target.value); setLoginFieldErrors(current => ({ ...current, password: "" })); }} />
          <Button type="submit" variant="contained" disabled={busy}>{t("api:login")}</Button>
        </Stack>
      </Box> : <Stack direction={{ xs: "column", sm: "row" }} spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
        {activeCompany !== null && <Button disabled={busy} onClick={() => void runOperation(async () => {
          await refreshClientVehicleSnapshot();
          if (isAppointmentApiEnabled) await refreshAppointmentSnapshot();
          replaceServerCatalogOverrides(activeCompany.id, await loadApiCatalogOverrides());
          setLoadedCompanyId(activeCompany.id);
          setRevision((previousRevision) => previousRevision + 1);
        })}>{t("api:reload")}</Button>}
        {status === "ready" && activeCompany !== null && <>
          <Button disabled={busy} onClick={() => void runOperation(async () => {
            setImportReport(await importLocalClientsAndVehicles());
            setRevision((previousRevision) => previousRevision + 1);
            setNoticeKey("api:importComplete");
          })}>{t("api:importLocal")}</Button>
          <Button disabled={busy} onClick={() => void runOperation(async () => {
            saveAndDownloadLocalBackup();
            setNoticeKey("api:backupComplete");
          })}>{t("api:exportLocal")}</Button>
        </>}
        {(status === "ready" || status === "authenticated-error") && <>
          <Button disabled={busy} onClick={() => void runOperation(async () => {
            await logout();
            authenticatedSession.current = false;
            clearCompanyContext();
            clearServerCatalogOverrides();
            setErrorKey("");
            setNoticeKey("");
            setPassword("");
            setImportReport(null);
            clearAppointmentSnapshot();
            replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
            setStatus("login");
          })}>{t("api:logout")}</Button>
        </>}
      </Stack>}
    </Stack>;

  if (status !== "ready") return controlPanel;

  if (activeCompany !== null && loadedCompanyId !== activeCompany.id) {
    return <ClientApiToolbarContext.Provider value={controlPanel}>
      <Stack spacing={2}>
        <ClientApiToolbar />
        {!errorKey && <Box sx={{ p: 4 }}><CircularProgress aria-label={t("api:loading")} /></Box>}
      </Stack>
    </ClientApiToolbarContext.Provider>;
  }

  return <ClientApiToolbarContext.Provider value={controlPanel}>
    <Box key={revision} sx={{ pointerEvents: busy ? "none" : "auto", opacity: busy ? 0.6 : 1 }} inert={busy}>{children}</Box>
  </ClientApiToolbarContext.Provider>;
}
