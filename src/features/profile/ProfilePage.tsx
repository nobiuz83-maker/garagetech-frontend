import { useEffect, useState } from "react";
import { Alert, Card, CardContent, CircularProgress, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { ApiError, loadCurrentUser } from "../../app/api/httpClient";

interface UserProfile {
  id: string;
  name: string;
  email: string;
}

export default function ProfilePage() {
  const { t } = useTranslation(["profile", "api"]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasLoadError, setHasLoadError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    void loadCurrentUser()
      .then((currentUser) => {
        if (isMounted) setProfile(currentUser);
      })
      .catch((error: unknown) => {
        if (isMounted) setHasLoadError(error instanceof ApiError);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <Card sx={{ maxWidth: 680, mx: "auto", mt: { xs: 2, md: 5 } }}>
      <CardContent>
        <Stack spacing={2}>
          <Typography variant="h5" component="h1">{t("profile:title")}</Typography>
          {profile ? (
            <>
              <Typography>{t("profile:name", { name: profile.name })}</Typography>
              <Typography>{t("profile:email", { email: profile.email })}</Typography>
            </>
          ) : hasLoadError ? (
            <Alert severity="error">{t("profile:loadFailed")}</Alert>
          ) : (
            <CircularProgress aria-label={t("api:loading")} />
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
