const torontoDateTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function torontoCivilTime(instant: Date): string {
  const parts = new Map(torontoDateTime.formatToParts(instant).map((part) => [part.type, part.value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}T${parts.get('hour')}:${parts.get('minute')}`;
}

export function todayInToronto(): string {
  return torontoCivilTime(new Date()).slice(0, 10);
}

export function appointmentStartInstant(date: string, time: string): Date | null {
  const civilTime = `${date}T${time}`;
  const desiredTimestamp = Date.parse(`${civilTime}:00Z`);
  if (!Number.isFinite(desiredTimestamp)) return null;
  let timestamp = desiredTimestamp;
  // Resolve the Toronto offset without interpreting civil appointment times in the browser's timezone.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const representedTimestamp = Date.parse(`${torontoCivilTime(new Date(timestamp))}:00Z`);
    timestamp += desiredTimestamp - representedTimestamp;
  }
  const instant = new Date(timestamp);
  return torontoCivilTime(instant) === civilTime ? instant : null;
}
