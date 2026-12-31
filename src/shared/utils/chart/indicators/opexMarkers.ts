const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Monthly options expirations (third Fridays) within the chart window. */
export function opexMarkersBetween(startTs: number, endTs: number): { x: number; label: string }[] {
  const markers: { x: number; label: string }[] = [];
  const start = new Date(startTs);
  const end = new Date(endTs);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || startTs > endTs) return markers;

  const lastMonth = end.getFullYear() * 12 + end.getMonth();
  for (let calendarMonth = start.getFullYear() * 12 + start.getMonth(); calendarMonth <= lastMonth; calendarMonth++) {
    const year = Math.floor(calendarMonth / 12);
    const month = calendarMonth - year * 12;
    const firstDow = new Date(year, month, 1).getDay();
    const x = new Date(year, month, 1 + ((5 - firstDow + 7) % 7) + 14).getTime();
    if (x >= startTs && x <= endTs) markers.push({ x, label: MONTHS[month] });
  }
  return markers;
}
