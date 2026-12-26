import type { YearCalendar } from '../../domain/year/index.js';

/** Shared by the SVG on screen and by the canvas of the saved image, so both always match. */

export const BAR_WIDTH = 1000;
export const BAR_HEIGHT = 200;
/** Stops at both ends of the bar. */
export const COLLAR = { width: 14, height: 56 };
const SLEEVE = 22;

export interface Plate {
  readonly week: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The year as a barbell: one plate per week, as tall as the number of workouts in it. */
export function barPlates(weeks: readonly number[], tallest = Math.max(4, ...weeks)): Plate[] {
  const slot = (BAR_WIDTH - 2 * SLEEVE) / weeks.length;
  return weeks.flatMap((count, week) => {
    if (count === 0) return [];
    const height = 40 + ((BAR_HEIGHT - 40) * count) / tallest;
    return [
      {
        week,
        x: SLEEVE + week * slot + slot * 0.12,
        y: (BAR_HEIGHT - height) / 2,
        width: slot * 0.76,
        height,
      },
    ];
  });
}

/** Horizontal position of the first day of each month over the bar. */
export function monthTicks(calendar: YearCalendar): { month: number; x: number }[] {
  const slot = (BAR_WIDTH - 2 * SLEEVE) / calendar.weekCount;
  return Array.from({ length: 12 }, (_, month) => {
    const day = Date.UTC(calendar.year, month, 1) / 86_400_000;
    return { month, x: SLEEVE + ((day - calendar.firstMonday) / 7) * slot };
  });
}

export interface IconGrid {
  readonly width: number;
  readonly height: number;
  readonly items: readonly { readonly x: number; readonly y: number; readonly fill: number }[];
}

/** Largest icon size that fits `count` items in the box. The last one may be partly filled. */
export function iconGrid(
  count: number,
  aspect: number,
  boxWidth: number,
  boxHeight: number,
  gap: number,
): IconGrid {
  const total = Math.min(60, Math.ceil(count - 1e-9));
  let width = 0;
  let columns = 1;
  for (let tryColumns = 1; tryColumns <= total; tryColumns++) {
    const rows = Math.ceil(total / tryColumns);
    const byWidth = (boxWidth - gap * (tryColumns - 1)) / tryColumns;
    const byHeight = ((boxHeight - gap * (rows - 1)) / rows) * aspect;
    const candidate = Math.min(byWidth, byHeight);
    if (candidate > width) {
      width = candidate;
      columns = tryColumns;
    }
  }
  const height = width / aspect;
  return {
    width,
    height,
    items: Array.from({ length: total }, (_, index) => ({
      x: (index % columns) * (width + gap),
      y: Math.floor(index / columns) * (height + gap),
      fill: index === total - 1 && count < total ? count - (total - 1) : 1,
    })),
  };
}
