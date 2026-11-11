import { useTranslation } from "react-i18next";
import { Typography } from "@mui/material";

export default function InterventionsPage() {
  const { t } = useTranslation();
  return <Typography variant="h5">{t("interventions:title")}</Typography>;
}
