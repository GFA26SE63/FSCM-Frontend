import { isIsoDate } from '@/shared/router/listState';

export function parseHolidayDay(value: string): string | null {
  if (!/^\d{2}\/\d{2}$/.test(value)) return null;
  const key = `${value.slice(3)}-${value.slice(0, 2)}`;
  return isIsoDate(`2000-${key}`) ? key : null;
}

export const formatHolidayDay = (key: string) => `${key.slice(3)}/${key.slice(0, 2)}`;
export const compareHolidayDays = (a: string, b: string) => (parseHolidayDay(a) ?? '').localeCompare(parseHolidayDay(b) ?? '');

// A leap-year template contains every possible day and lets ranges wrap at New Year.
export function mergeHolidayRange(dates: string[], from: string, to: string): string[] {
  const first = parseHolidayDay(from);
  const last = parseHolidayDay(to);
  if (!first || !last) return dates;
  const result = new Set(dates);
  const day = new Date(`2000-${first}T00:00:00Z`);
  for (;;) {
    const key = day.toISOString().slice(5, 10);
    result.add(formatHolidayDay(key));
    if (key === last) break;
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCFullYear() > 2000) day.setUTCFullYear(2000);
  }
  return [...result].sort(compareHolidayDays);
}
