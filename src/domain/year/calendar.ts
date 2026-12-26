/**
 * Calendar helpers in the lifter's own time zone.
 * A day is a whole number, so week and span math never crosses a DST change.
 */

const DAY_MS = 86_400_000;

/** Number of the local calendar day. Consecutive days are consecutive numbers. */
export function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

export function dayNumberOf(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/** 0 = Monday ... 6 = Sunday, same order as WEEKDAYS. */
export function weekdayIndex(day: number): number {
  return (new Date(day * DAY_MS).getUTCDay() + 6) % 7;
}

export function mondayOf(day: number): number {
  return day - weekdayIndex(day);
}

export function dayParts(day: number): { year: number; month: number; day: number } {
  const date = new Date(day * DAY_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export interface YearCalendar {
  readonly year: number;
  readonly firstDay: number;
  readonly lastDay: number;
  /** Monday of the week that contains January 1st. */
  readonly firstMonday: number;
  /** Monday to Sunday weeks that touch the year: 53, or 54 in rare leap years. */
  readonly weekCount: number;
}

export function yearCalendar(year: number): YearCalendar {
  const firstDay = dayNumberOf(year, 1, 1);
  const lastDay = dayNumberOf(year, 12, 31);
  const firstMonday = mondayOf(firstDay);
  return {
    year,
    firstDay,
    lastDay,
    firstMonday,
    weekCount: (mondayOf(lastDay) - firstMonday) / 7 + 1,
  };
}
