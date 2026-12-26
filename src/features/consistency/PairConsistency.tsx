import React, { useState } from 'react';
import { dayOfIso } from '../../domain/consistency.js';
import { dayParts } from '../../domain/year/calendar.js';
import type { Constancia } from '../../sync/index.js';
import { dayLabel } from '../year/format.js';
import { MonthCalendar } from './MonthCalendar.js';
import { WeekStrip } from './WeekStrip.js';
import { streakSentence, weekSentence } from './format.js';
import './consistency.css';

export interface PersonConsistency {
  readonly nome: string;
  /** `null` quando a pessoa desligou o compartilhamento. */
  readonly constancia: Constancia | null;
}

/** Duas pessoas lado a lado. Só dias e nome do treino: carga nunca chega aqui. */
export function PairConsistency({
  me,
  partner,
  today,
}: {
  me: PersonConsistency;
  partner: PersonConsistency;
  today: number;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const people = [me, partner];
  const daysOf = ({ constancia }: PersonConsistency) => constancia?.dias ?? [];
  const on = (person: PersonConsistency, day: number) =>
    daysOf(person).filter(({ data }) => dayOfIso(data) === day);
  const all = people.flatMap(daysOf).map(({ data }) => dayOfIso(data));

  return (
    <section className="tita-pair" data-testid="pair-consistency" aria-label="Vocês dois">
      <div className="tita-pair__week">
        {people.map((person, index) => (
          <div key={index} data-person={index}>
            <h3>{person.nome}</h3>
            {person.constancia ? (
              <>
                <WeekStrip constancia={person.constancia} today={today} />
                <p>
                  {[weekSentence(person.constancia.semana), streakSentence(person.constancia)]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </>
            ) : (
              <p>Não está compartilhando os dias agora.</p>
            )}
          </div>
        ))}
      </div>
      <MonthCalendar
        today={today}
        firstDay={Math.min(today, ...all)}
        renderDay={(day) => {
          const trained = people.map((person) => on(person, day).length > 0);
          const who = people.filter((_, index) => trained[index]).map(({ nome }) => nome);
          return (
            <button
              key={day}
              type="button"
              className="tita-day"
              data-today={day === today || undefined}
              aria-pressed={selected === day}
              disabled={who.length === 0}
              aria-label={`${dayLabel(day)}${who.length ? `, ${who.join(' e ')}` : ''}`}
              onClick={() => setSelected(selected === day ? null : day)}
            >
              {dayParts(day).day}
              <span className="tita-pair__marks" aria-hidden="true">
                {trained.map((done, index) => (
                  <i key={index} data-person={index} data-done={done || undefined} />
                ))}
              </span>
            </button>
          );
        }}
      />
      {selected !== null && (
        <dl className="tita-pair__day" aria-live="polite">
          <dt>{dayLabel(selected)}</dt>
          {people.map((person, index) => (
            <dd key={index} data-person={index}>
              <strong>{person.nome}</strong>{' '}
              {on(person, selected)
                .map(({ rotina }) => rotina)
                .join(' e ') || 'sem treino'}
            </dd>
          ))}
        </dl>
      )}
    </section>
  );
}
