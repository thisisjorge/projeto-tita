import React from 'react';
import { yearCalendar } from '../../domain/year/index.js';
import { BAR_HEIGHT, BAR_WIDTH, COLLAR, barPlates, monthTicks } from './geometry.js';
import { MONTHS } from './format.js';
import './year-bar.css';

/** The year as a barbell. Decorative: every caller states the same numbers in text. */
export function YearBar({
  year,
  weeks,
  highlight,
  planned,
  animate = false,
}: {
  year: number;
  weeks: readonly number[];
  /** Weeks painted in the accent color. Without it, all plates are. */
  highlight?: { readonly startWeek: number; readonly length: number };
  /** Weeks still to come, drawn as empty plates. */
  planned?: readonly number[];
  animate?: boolean;
}) {
  const inHighlight = (week: number) =>
    !highlight || (week >= highlight.startWeek && week < highlight.startWeek + highlight.length);
  const tallest = Math.max(4, ...weeks, ...(planned ?? []));
  return (
    <div className="tita-year-bar" aria-hidden="true">
      <svg
        viewBox={`0 0 ${BAR_WIDTH} ${BAR_HEIGHT}`}
        preserveAspectRatio="none"
        className={animate ? 'is-animated' : undefined}
      >
        <rect
          className="tita-year-bar__rod"
          y={BAR_HEIGHT / 2 - 7}
          width={BAR_WIDTH}
          height={14}
          rx={3}
        />
        {[0, BAR_WIDTH - COLLAR.width].map((x) => (
          <rect
            key={`collar-${x}`}
            className="tita-year-bar__rod"
            x={x}
            y={(BAR_HEIGHT - COLLAR.height) / 2}
            {...COLLAR}
          />
        ))}
        {barPlates(planned ?? [], tallest).map(({ week, ...box }) => (
          <rect key={`planned-${week}`} className="tita-year-bar__planned" {...box} rx={3} />
        ))}
        {barPlates(weeks, tallest).map((plate) => (
          <rect
            key={plate.week}
            className={
              inHighlight(plate.week) ? 'tita-year-bar__plate' : 'tita-year-bar__plate is-quiet'
            }
            x={plate.x}
            y={plate.y}
            width={plate.width}
            height={plate.height}
            rx={3}
            style={{ '--week': plate.week } as React.CSSProperties}
          />
        ))}
      </svg>
      <div className="tita-year-bar__months">
        {monthTicks(yearCalendar(year)).map(({ month, x }) => (
          <span key={month} style={{ left: `${(x / BAR_WIDTH) * 100}%` }}>
            {MONTHS[month]![0]!.toUpperCase()}
          </span>
        ))}
      </div>
    </div>
  );
}
