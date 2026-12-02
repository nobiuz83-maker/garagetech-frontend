import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, FormHelperText, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { loadAppointmentAvailability, type AppointmentAvailability, type AppointmentAvailabilityDay, type AppointmentSlot } from './appointment.availability';
import { todayInToronto } from './appointment.time';

interface AppointmentAvailabilityPickerProps {
  date: string;
  durationMinutes: number;
  excludeId?: string;
  startTime: string;
  selectedEndTime: string;
  error?: string;
  onDateChange: (date: string) => void;
  onStartTimeChange: (slot: AppointmentSlot) => void;
  onRejectedTime: (reason: string) => void;
}

export default function AppointmentAvailabilityPicker(props: AppointmentAvailabilityPickerProps) {
  const { t, i18n } = useTranslation();
  const [monthView, setMonthView] = useState({ selectedDate: props.date, monthOffset: 0 });
  const [monthResult, setMonthResult] = useState<{ requestKey: string; availability: AppointmentAvailability | null; failed: boolean }>();
  const [dayResult, setDayResult] = useState<{ requestKey: string; availability: AppointmentAvailabilityDay | null; failed: boolean }>();
  const [rejectedSelection, setRejectedSelection] = useState<{ requestKey: string; slot: AppointmentSlot }>();
  const monthOffset = monthView.selectedDate === props.date ? monthView.monthOffset : 0;
  const monthDate = firstOfMonth(props.date);
  monthDate.setUTCMonth(monthDate.getUTCMonth() + monthOffset);
  const monthStart = toDateKey(new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth(), 1, 12)));
  const monthEnd = toDateKey(new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0, 12)));
  const monthRequestKey = `${monthStart}:${monthEnd}:${props.durationMinutes}:${props.excludeId ?? ''}`;
  const dayRequestKey = `${props.date}:${props.durationMinutes}:${props.excludeId ?? ''}`;
  const monthAvailability = monthResult?.requestKey === monthRequestKey ? monthResult.availability : null;
  const selectedDayAvailability = dayResult?.requestKey === dayRequestKey ? dayResult.availability : null;
  const loadingMonth = monthResult?.requestKey !== monthRequestKey;
  const loadingDay = dayResult?.requestKey !== dayRequestKey;
  const availabilityError = (monthResult?.requestKey === monthRequestKey && monthResult.failed)
    || (dayResult?.requestKey === dayRequestKey && dayResult.failed);
  const rejectedSlot = rejectedSelection?.requestKey === dayRequestKey ? rejectedSelection.slot : null;
  const selectedDaySlots = selectedDayAvailability?.isOpen
    ? selectedDayAvailability.slots.filter((slot) => slot.startTime >= selectedDayAvailability.openingTime && slot.startTime < selectedDayAvailability.closingTime)
    : [];
  const availableDays = useMemo(() => new Map(monthAvailability?.days.map((day) => [day.date, day]) ?? []), [monthAvailability]);

  useEffect(() => {
    let active = true;
    void loadAppointmentAvailability(monthStart, monthEnd, props.durationMinutes, props.excludeId)
      .then((availability) => { if (active) setMonthResult({ requestKey: monthRequestKey, availability, failed: false }); })
      .catch(() => { if (active) setMonthResult({ requestKey: monthRequestKey, availability: null, failed: true }); });
    return () => { active = false; };
  }, [monthStart, monthEnd, monthRequestKey, props.durationMinutes, props.excludeId]);

  useEffect(() => {
    let active = true;
    void loadAppointmentAvailability(props.date, props.date, props.durationMinutes, props.excludeId)
      .then((availability) => { if (active) setDayResult({ requestKey: dayRequestKey, availability: availability.days[0] ?? null, failed: false }); })
      .catch(() => { if (active) setDayResult({ requestKey: dayRequestKey, availability: null, failed: true }); });
    return () => { active = false; };
  }, [dayRequestKey, props.date, props.durationMinutes, props.excludeId]);

  const monthLabel = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthDate);
  const firstWeekdayOffset = (new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth(), 1, 12)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0, 12)).getUTCDate();
  const calendarCells = [...Array.from({ length: firstWeekdayOffset }, () => null), ...Array.from({ length: daysInMonth }, (_, dayIndex) => dayIndex + 1)];

  function selectSlot(slot: AppointmentSlot): void {
    if (slot.status !== 'available') {
      setRejectedSelection({ requestKey: dayRequestKey, slot });
      props.onRejectedTime(slot.reason ?? 'occupied');
      return;
    }
    setRejectedSelection(undefined);
    props.onStartTimeChange(slot);
  }

  return <Stack spacing={1}>
    <Typography variant="subtitle1">{t('service:appointmentAvailability')}</Typography>
    <Box aria-label={t('service:availabilityLegend')} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      {(['available', 'partial', 'unavailable', 'closed'] as const).map((status) => <Typography key={status} variant="caption" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
        <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: statusColor(status) }} />
        {t(`service:availability.${status}`)}
      </Typography>)}
      <Typography variant="caption">{t('service:availability.selected')}</Typography>
    </Box>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <Button aria-label={t('service:previousMonth')} onClick={() => setMonthView((current) => ({ selectedDate: props.date, monthOffset: (current.selectedDate === props.date ? current.monthOffset : 0) - 1 }))}>‹</Button>
      <Typography aria-live="polite" sx={{ textTransform: 'capitalize' }}>{monthLabel}</Typography>
      <Button aria-label={t('service:nextMonth')} onClick={() => setMonthView((current) => ({ selectedDate: props.date, monthOffset: (current.selectedDate === props.date ? current.monthOffset : 0) + 1 }))}>›</Button>
    </Stack>
    {loadingMonth && <CircularProgress size={22} aria-label={t('api:loadingAppointments')} />}
    <Box role="grid" aria-label={t('service:appointmentAvailability')} sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5 }}>
      {Array.from({ length: 7 }, (_, weekdayIndex) => <Typography key={`weekday-${weekdayIndex}`} role="columnheader" variant="caption" sx={{ textAlign: 'center' }}>
        {new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'fr-CA', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, weekdayIndex + 1, 12)))}
      </Typography>)}
      {calendarCells.map((dayNumber, cellIndex) => {
        if (dayNumber === null) return <Box key={`empty-${cellIndex}`} />;
        const dateKey = toDateKey(new Date(Date.UTC(monthDate.getUTCFullYear(), monthDate.getUTCMonth(), dayNumber, 12)));
        const day = availableDays.get(dateKey);
        const dayStatus = day?.status ?? 'closed';
        const isSelected = dateKey === props.date;
        const isPast = dateKey < todayInToronto();
        return <Button key={dateKey} role="gridcell" aria-label={t('service:availabilityDate', { date: dateKey, status: t(`service:availability.${dayStatus}`), count: day?.availableSlots ?? 0 })}
          aria-pressed={isSelected} disabled={isPast || !day || day.status === 'closed'} onClick={() => props.onDateChange(dateKey)}
          sx={{ minWidth: 0, minHeight: 42, p: 0.5, display: 'flex', flexDirection: 'column', color: dayStatus === 'closed' ? 'text.disabled' : 'text.primary', bgcolor: isSelected ? 'primary.main' : statusColor(dayStatus), border: isSelected ? '2px solid' : '1px solid transparent', borderColor: isSelected ? 'primary.dark' : 'transparent', '&:hover': { bgcolor: isSelected ? 'primary.dark' : statusColor(dayStatus) } }}>
          <Typography variant="body2" sx={{ color: isSelected ? 'primary.contrastText' : undefined }}>{dayNumber}</Typography>
          {day && <Box component="span" aria-hidden="true" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: statusColor(day.status), border: isSelected ? '1px solid white' : 'none' }} />
            <Typography variant="caption" sx={{ color: isSelected ? 'primary.contrastText' : undefined, lineHeight: 1 }}>{day.availableSlots}</Typography>
          </Box>}
        </Button>;
      })}
    </Box>
    {availabilityError && <Alert severity="error">{t('service:availabilityError')}</Alert>}
    <Typography variant="subtitle2">{t('service:availableTimes')}</Typography>
    {loadingDay && <CircularProgress size={22} aria-label={t('api:loadingAppointments')} />}
    {selectedDayAvailability && !selectedDayAvailability.isOpen && <Typography role="status" color="text.secondary">{t('service:availabilityClosedDay')}</Typography>}
    {selectedDayAvailability?.isOpen && selectedDaySlots.length === 0 && <Typography role="status" color="text.secondary">{t('service:availabilityNoSlotsForDuration')}</Typography>}
    {selectedDayAvailability?.isOpen && selectedDaySlots.length > 0 && <Box role="group" aria-label={t('service:availableTimes')} aria-invalid={Boolean(props.error)} sx={{ p: props.error ? 0.5 : 0, border: props.error ? 1 : 0, borderColor: props.error ? 'error.main' : 'transparent', borderRadius: 1 }}>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 0.75, maxHeight: 220, overflowY: 'auto' }}>
      {selectedDaySlots.map((slot) => {
        const isSelected = slot.status === 'available' && slot.startTime === props.startTime && slot.endTime === props.selectedEndTime;
        return <Button key={slot.startTime} aria-pressed={isSelected} onClick={() => selectSlot(slot)} sx={{ bgcolor: isSelected ? 'primary.main' : statusColor(slot.status), color: isSelected ? 'primary.contrastText' : 'text.primary', '&:hover': { bgcolor: isSelected ? 'primary.dark' : statusColor(slot.status) } }}>
          {slot.startTime}
        </Button>;
      })}
    </Box>
    {props.error && <FormHelperText error>{props.error}</FormHelperText>}
    </Box>}
    {rejectedSlot?.status === 'unavailable' && rejectedSlot.nextAvailableStartTime && <Button size="small" onClick={() => {
      const nextSlot = selectedDayAvailability?.slots.find((slot) => slot.startTime === rejectedSlot.nextAvailableStartTime && slot.status === 'available');
      if (nextSlot) {
        setRejectedSelection(undefined);
        props.onStartTimeChange(nextSlot);
      }
    }}>{t('service:useNextAvailable', { time: rejectedSlot.nextAvailableStartTime })}</Button>}
  </Stack>;
}

function firstOfMonth(date: string): Date {
  const parsedDate = new Date(`${date}T12:00:00Z`);
  return new Date(Date.UTC(parsedDate.getUTCFullYear(), parsedDate.getUTCMonth(), 1, 12));
}

function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function statusColor(status: AppointmentAvailabilityDay['status'] | AppointmentSlot['status']): string {
  if (status === 'available') return '#c8e6c9';
  if (status === 'partial') return '#ffe0b2';
  if (status === 'unavailable') return '#ffcdd2';
  return '#eeeeee';
}
