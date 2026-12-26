import React from 'react';
import { dayOfIso } from '../../domain/consistency.js';
import type { Constancia } from '../../sync/index.js';
import { CheckIcon } from '../../ui/components/icons.js';
import { WEEKDAY_NAMES } from '../year/format.js';
import './consistency.css';

const LETTERS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] as const;

/** Os sete dias da semana atual: feito, planejado ou descanso. */
export function WeekStrip({
  constancia,
  isPlanned,
  today,
}: {
  constancia: Constancia;
  /** Sem ele (visão da outra pessoa) só os dias feitos aparecem. */
  isPlanned?: (day: number) => boolean;
  today: number;
}) {
  const monday = dayOfIso(constancia.semana.inicio);
  const done = new Set(constancia.dias.map(({ data }) => dayOfIso(data)));
  return (
    <ol className="tita-week-strip">
      {LETTERS.map((letter, index) => {
        const day = monday + index;
        const state = done.has(day)
          ? 'done'
          : isPlanned?.(day) && !(constancia.semana.cumprida && day < today)
            ? 'planned'
            : 'rest';
        const label = { done: 'treinou', planned: 'planejado', rest: 'descanso' }[state];
        return (
          <li key={index} data-state={state} data-today={day === today || undefined}>
            <span aria-hidden="true">{letter}</span>
            <i aria-hidden="true">{state === 'done' && <CheckIcon size={18} strokeWidth={3} />}</i>
            {(isPlanned || state === 'done') && (
              <span className="sr-only">
                {WEEKDAY_NAMES[index]}, {label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
