/**
 * Calendar helpers. All dates are interpreted in the device's local time zone.
 */

/** True for Saturday (6) and Sunday (0). Holidays are not modelled. */
export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

/**
 * Last working day of a month, as a local-midnight Date.
 * If the last calendar day is a Saturday or Sunday, returns the preceding Friday.
 *
 * @param year full year, e.g. 2026
 * @param monthIndex 0-11 (January = 0)
 */
export function lastWorkingDayOfMonth(year: number, monthIndex: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0);
  const dow = lastDay.getDay();
  if (dow === 6) {
    lastDay.setDate(lastDay.getDate() - 1);
  } else if (dow === 0) {
    lastDay.setDate(lastDay.getDate() - 2);
  }
  return lastDay;
}

/** Whole calendar days from `a` to `b` (positive when `b` is later). DST-safe. */
export function calendarDaysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}
