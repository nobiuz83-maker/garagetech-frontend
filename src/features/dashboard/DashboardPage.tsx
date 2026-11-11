import CommercialDashboard from "../commercial/CommercialDashboard";
import InventoryAlerts from "../inventory/InventoryAlerts";
import { formatNumber } from "../../app/i18n/formatters";
import { useTranslation } from "react-i18next";
import { Box, Card, CardContent, Typography } from "@mui/material";

const statistics = [
  { label: "navigation:clients", value: 120 },
  { label: "navigation:vehicles", value: 185 },
  { label: "navigation:interventions", value: 24 },
  { label: "dashboard:pending", value: 8 },
];

export default function DashboardPage() {
  const { t } = useTranslation();
  return (
    <>
      <Typography variant="h5" sx={{ mb: 3, fontWeight: 600 }}>
        {t("dashboard:title")}
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },
          gap: 3,
        }}
      >
        {statistics.map((stat) => (
          <Card key={stat.label}>
            <CardContent>
              <Typography color="text.secondary">{t(stat.label)}</Typography>
              <Typography variant="h4" sx={{ mt: 1, fontWeight: 700 }}>
                {formatNumber(stat.value)}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>
      <InventoryAlerts />
      <CommercialDashboard />
    </>
  );
}
