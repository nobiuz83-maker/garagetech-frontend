import ClientApiToolbar from "../../app/api/ClientApiToolbar";
import { isInterventionApiEnabled } from "../../features/interventions/intervention.repository";
import { isAppointmentApiEnabled } from "../../features/appointments/appointment.snapshot";
import { isClientApiEnabled } from "../../app/api/clientVehicleSnapshot";
import { inventoryAlerts } from "../../features/inventory/inventory.reports";
import { useCommerceData } from "../../features/inventory/commerce.hooks";
import { useCompanyContext } from "../../features/companies/useCompanyContext";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "../LanguageSwitcher";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Alert,
  AppBar,
  Badge,
  Box,
  Button,
  Drawer,
  MenuItem,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  TextField,
  Typography,
} from "@mui/material";
import {
  Settings,
  Dashboard,
  Business,
  Event,
  DirectionsCar,
  Engineering,
  Menu as MenuIcon,
  People,
} from "@mui/icons-material";

const drawerWidth = 240;

function usesLocalBrowserData(pathname: string): boolean {
  if (pathname === "/clients" || pathname === "/vehicles") return !isClientApiEnabled;
  if (pathname === "/appointments") return !isAppointmentApiEnabled;
  if (pathname === "/interventions" || pathname === "/products" || pathname === "/invoices" || pathname === "/payments") return !isInterventionApiEnabled;
  return ["/accounting", "/estimates", "/work-orders", "/suppliers", "/purchases", "/inventory", "/settings", "/"].some(
    (localPath) => pathname === localPath || localPath !== "/" && pathname.startsWith(`${localPath}/`),
  );
}


const navigation = [
  { label: "accounting:title", path: "/accounting", icon: <Dashboard /> },
  { label: "commercial:estimate", path: "/estimates", icon: <Engineering /> },
  { label: "commercial:workOrder", path: "/work-orders", icon: <Engineering /> },
  { label: "commercial:invoice", path: "/invoices", icon: <Engineering /> },
  { label: "commercial:payments", path: "/payments", icon: <Engineering /> },

  { label: "navigation:products", path: "/products", icon: <Engineering /> },
  { label: "navigation:suppliers", path: "/suppliers", icon: <People /> },
  { label: "navigation:purchases", path: "/purchases", icon: <DirectionsCar /> },
  { label: "navigation:inventory", path: "/inventory", icon: <Engineering /> },
  { label: "navigation:settings", path: "/settings", icon: <Settings /> },
  { label: "navigation:appointments", path: "/appointments", icon: <Event /> },
  { label: "navigation:dashboard", path: "/", icon: <Dashboard /> },
  { label: "navigation:companies", path: "/companies", icon: <Business /> },
  { label: "navigation:profile", path: "/profile", icon: <People /> },
  { label: "navigation:clients", path: "/clients", icon: <People /> },
  { label: "navigation:vehicles", path: "/vehicles", icon: <DirectionsCar /> },
  {
    label: "navigation:interventions",
    path: "/interventions",
    icon: <Engineering />,
  },
];

export default function AppLayout() {
  const { t } = useTranslation();
  const companyContext = useCompanyContext();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const alerts = useCommerceData(inventoryAlerts);

  const currentPage =
    navigation.find((item) => item.path === location.pathname)?.label ??
    "GarageTech Lab";

  const drawerContent = (
    <Box sx={{ pt: 2 }}>
      <Typography variant="h6" sx={{ px: 2, mb: 2 }}>
        GarageTech Lab
      </Typography>

      <List>
        {navigation.map((item) => (
          <ListItemButton
            key={item.path}
            component={NavLink}
            to={item.path}
            onClick={() => setMobileOpen(false)}
            sx={{
              "&.active": {
                bgcolor: "action.selected",
                color: "primary.main",
              },
            }}
          >
            <ListItemIcon>{item.path === "/inventory" ? <Badge badgeContent={alerts.data?.length ?? 0} color="warning">{item.icon}</Badge> : item.icon}</ListItemIcon>
            <ListItemText primary={t(item.label)} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: "flex", minWidth: 0, minHeight: "100vh" }}>
      <AppBar
        position="fixed"
        sx={{
          width: { md: `calc(100% - ${drawerWidth}px)` },
          ml: { md: `${drawerWidth}px` },
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          <IconButton
            color="inherit"
            edge="start"
            onClick={() => setMobileOpen(true)}
            sx={{ mr: 2, display: { md: "none" } }}
            aria-label={t("common:openMenu")}
          >
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" sx={{ flexGrow: 1, minWidth: 0, fontSize: { xs: "1rem", sm: "1.25rem" } }}>{t(currentPage)}</Typography>
          {isClientApiEnabled && companyContext.companies.length > 1 && (
            <TextField
              select
              size="small"
              label={t('company:selectCompany')}
              value={companyContext.activeCompany?.id ?? ''}
              onChange={(event) => void companyContext.selectCompany(event.target.value)}
              sx={{ minWidth: { xs: 150, sm: 220 }, bgcolor: 'background.paper', borderRadius: 1 }}
            >
              <MenuItem value="" disabled>{t('company:selectCompany')}</MenuItem>
              {companyContext.companies.map((company) => (
                <MenuItem key={company.id} value={company.id}>{company.displayName}</MenuItem>
              ))}
            </TextField>
          )}
          <LanguageSwitcher />
        </Toolbar>
      </AppBar>

      <Box
        component="nav"
        sx={{ width: { md: drawerWidth }, flexShrink: { md: 0 } }}
      >
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          sx={{
            display: { xs: "block", md: "none" },
            "& .MuiDrawer-paper": { width: drawerWidth },
          }}
        >
          {drawerContent}
        </Drawer>

        <Drawer
          variant="permanent"
          open
          sx={{
            display: { xs: "none", md: "block" },
            "& .MuiDrawer-paper": { width: drawerWidth },
          }}
        >
          {drawerContent}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          p: { xs: 2, sm: 3 },
          pt: { xs: 10, sm: 11 },
        }}
      >
        <ClientApiToolbar />
        {usesLocalBrowserData(location.pathname) && (!isClientApiEnabled || companyContext.activeCompany !== null)
          && <Alert severity="warning" sx={{ mb: 2 }}>{t("common:localDataNotice")}</Alert>}
        {isClientApiEnabled && companyContext.activeCompany === null && location.pathname !== "/" && location.pathname !== "/companies" && location.pathname !== "/profile"
          ? <Alert
              severity="info"
              action={<Button component={NavLink} to="/companies" color="inherit">{t("company:manageCompanies")}</Button>}
            >
              {t("company:companyRequiredForModule")}
            </Alert>
          : <Outlet key={companyContext.activeCompany?.id ?? 'local'} />}
      </Box>
    </Box>
  );
}
