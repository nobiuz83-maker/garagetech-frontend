import { Box, Card, CardContent, Typography } from "@mui/material";

const statistics = [
  { label: "Clients", value: 120 },
  { label: "Véhicules", value: 185 },
  { label: "Interventions", value: 24 },
  { label: "En attente", value: 8 },
];

export default function DashboardPage() {
  return (
    <>
      <Typography variant="h5" sx={{ mb: 3, fontWeight: 600 }}>
        Vue d'ensemble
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
              <Typography color="text.secondary">{stat.label}</Typography>
              <Typography variant="h4" sx={{ mt: 1, fontWeight: 700 }}>
                {stat.value}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>
    </>
  );
}
