import { appointmentServiceName } from '../catalog/appointmentService';
import { useState } from 'react';
import { Box, Button, Card, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { Appointment } from '../service/service.types';
import { formatDate } from '../../app/i18n/formatters';
import { dateKey, statusColors } from "./calendar.utils";
export default function AppointmentCalendar({ appointments, onSelect, onCreate }: { appointments: Appointment[]; onSelect: (a: Appointment) => void; onCreate: (date: string) => void }) {
  const { t, i18n } = useTranslation();
  const [date, setDate] = useState(dateKey(new Date()));
  const [view, setView] = useState('month');
  const anchor = new Date(`${date}T12:00:00`);
  const start = new Date(anchor);
  if (view === 'month') start.setDate(1);
  if (view !== 'day') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const count = view === 'month' ? 42 : view === 'week' ? 7 : 1;
  function move(direction: number) {
    const next = new Date(anchor);
    if (view === 'month') { next.setDate(1); next.setMonth(next.getMonth() + direction); }
    else next.setDate(next.getDate() + direction * (view === 'week' ? 7 : 1));
    setDate(dateKey(next));
  }
  return <Stack spacing={2}>

    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>

      <Button onClick={() => move(-1)}>
        {t('service:previous')}
      </Button>
      <Button onClick={() => setDate(dateKey(new Date()))}>
        {t('service:today')}
      </Button>
      <Button onClick={() => move(1)}>
        {t('service:next')}
      </Button>

      <TextField type="date" label={t('service:date')} slotProps={{ inputLabel: { shrink: true } }} value={date} onChange={e => { if (e.target.value) setDate(e.target.value); }} />

      <TextField select label={t('service:view')} value={view} onChange={e => setView(e.target.value)}>
        {['month', 'week', 'day'].map(v => <MenuItem key={v} value={v}>
          {t(`service:${v}`)}
        </MenuItem>)}
      </TextField>

    </Stack>

    <Typography variant="h6">
      {formatDate(anchor, { month: 'long', year: 'numeric' })}
    </Typography>

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: view === 'day' ? '1fr' : 'repeat(7, minmax(0, 1fr))' }, gap: 1 }}>

      {Array.from({ length: count }, (_, index) => {
        const day = new Date(start); day.setDate(day.getDate() + index); const key = dateKey(day);
        return <Card variant="outlined" key={key} sx={{ p: 1, minWidth: 0, minHeight: 100, opacity: view === 'month' && day.getMonth() !== anchor.getMonth() ? 0.65 : 1 }}>

          <Button size="small" onClick={() => onCreate(key)} aria-label={`${t('service:addAppointment')} ${formatDate(day)}`}>
            {formatDate(day, { weekday: 'short', day: 'numeric' })}
          </Button>

          {appointments.filter(a => a.date === key).sort((a, b) => a.startTime.localeCompare(b.startTime)).map(a => <Button key={a.id} fullWidth onClick={() => onSelect(a)} sx={{ display: 'block', textAlign: 'left', overflowWrap: 'anywhere', color: '#fff', bgcolor: statusColors[a.status], mb: 1, '&:hover': { bgcolor: statusColors[a.status], opacity: 0.9 } }}>
            {`${a.startTime}–${a.endTime} ${appointmentServiceName(a, i18n.resolvedLanguage ?? 'fr-CA')}`}
            <br />
            {t(`service:${a.status}`)}
          </Button>)}

        </Card>;
      })}

    </Box>

  </Stack>;
}
