import { calendarDaysBetween, isWeekend, lastWorkingDayOfMonth } from '../working-day';

const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

describe('lastWorkingDayOfMonth', () => {
  it('returns the last day when it is a weekday', () => {
    // 30 Apr 2026 is a Thursday.
    expect(ymd(lastWorkingDayOfMonth(2026, 3))).toEqual([2026, 4, 30]);
    // 30 Nov 2026 is a Monday.
    expect(ymd(lastWorkingDayOfMonth(2026, 10))).toEqual([2026, 11, 30]);
  });

  it('moves Saturday back to Friday', () => {
    // 31 Jan 2026 is a Saturday.
    expect(ymd(lastWorkingDayOfMonth(2026, 0))).toEqual([2026, 1, 30]);
  });

  it('moves Sunday back to Friday', () => {
    // 31 May 2026 is a Sunday.
    expect(ymd(lastWorkingDayOfMonth(2026, 4))).toEqual([2026, 5, 29]);
  });

  it('handles February in leap and non-leap years', () => {
    // 28 Feb 2026 is a Saturday.
    expect(ymd(lastWorkingDayOfMonth(2026, 1))).toEqual([2026, 2, 27]);
    // 29 Feb 2024 is a Thursday.
    expect(ymd(lastWorkingDayOfMonth(2024, 1))).toEqual([2024, 2, 29]);
  });

  it('handles December (year boundary)', () => {
    // 31 Dec 2028 is a Sunday.
    expect(ymd(lastWorkingDayOfMonth(2028, 11))).toEqual([2028, 12, 29]);
  });

  it('never returns a weekend, for ten years of months', () => {
    for (let year = 2024; year < 2034; year++) {
      for (let month = 0; month < 12; month++) {
        const result = lastWorkingDayOfMonth(year, month);
        expect(isWeekend(result)).toBe(false);
        expect(result.getMonth()).toBe(month);
      }
    }
  });
});

describe('calendarDaysBetween', () => {
  it('counts whole calendar days regardless of time of day', () => {
    expect(calendarDaysBetween(new Date(2026, 0, 30, 23, 59), new Date(2026, 1, 1, 0, 1))).toBe(2);
    expect(calendarDaysBetween(new Date(2026, 1, 1), new Date(2026, 0, 30))).toBe(-2);
    expect(calendarDaysBetween(new Date(2026, 0, 30), new Date(2026, 0, 30))).toBe(0);
  });
});
