import React, { useState } from 'react';
import { dayNumberOf, dayParts, mondayOf } from '../../domain/year/calendar.js';
import { ArrowLeftIcon, ArrowRightIcon } from '../../ui/components/icons.js';
import { MONTHS } from '../year/format.js';

/** Mês de segunda a domingo. Quem chama decide o que cada dia mostra. */
export function MonthCalendar({
  today,
  firstDay,
  renderDay,
  renderWeek,
}: {
  today: number;
  /** Primeiro treino registrado: antes dele não há o que ver. */
  firstDay: number;
  renderDay: (day: number) => React.ReactNode;
  renderWeek?: (monday: number) => React.ReactNode;
}) {
  const now = dayParts(today);
  const [offset, setOffset] = useState(0);
  const month = dayParts(dayNumberOf(now.year, now.month + offset, 1));
  const first = dayNumberOf(month.year, month.month, 1);
  const next = dayNumberOf(month.year, month.month + 1, 1);
  const weeks: number[] = [];
  for (let monday = mondayOf(first); monday < next; monday += 7) weeks.push(monday);
  const name = MONTHS[month.month - 1]!;

  return (
    <div className="tita-month">
      <div className="tita-month__head">
        <h2 aria-live="polite">
          {name[0]!.toUpperCase() + name.slice(1)}
          {month.year !== now.year && ` de ${month.year}`}
        </h2>
        <button
          type="button"
          className="tita-icon-button"
          aria-label="Mês anterior"
          disabled={first <= firstDay}
          onClick={() => setOffset(offset - 1)}
        >
          <ArrowLeftIcon size={22} />
        </button>
        <button
          type="button"
          className="tita-icon-button"
          aria-label="Mês seguinte"
          disabled={offset >= 0}
          onClick={() => setOffset(offset + 1)}
        >
          <ArrowRightIcon size={22} />
        </button>
      </div>
      <div className="tita-month__grid" data-weeks={renderWeek ? true : undefined}>
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((day) => (
          <span key={day} className="tita-month__weekday" aria-hidden="true">
            {day}
          </span>
        ))}
        {renderWeek && <span />}
        {weeks.map((monday) => (
          <React.Fragment key={monday}>
            {Array.from({ length: 7 }, (_, index) => {
              const day = monday + index;
              return day < first || day >= next ? <span key={day} /> : renderDay(day);
            })}
            {renderWeek?.(monday)}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
