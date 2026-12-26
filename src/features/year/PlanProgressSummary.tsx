import React from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { PlanProgress } from '../../domain/year/index.js';
import { YearBar } from './YearBar.js';
import { dayLabel, number, plural } from './format.js';
import './plan.css';

/** Where the plan stands, in one or two plain sentences. */
export function planSentence(progress: PlanProgress): string {
  const { plan, status, done, remaining, difference, neededPerWeek } = progress;
  if (status === 'UPCOMING') {
    return progress.daysUntilStart === 1
      ? 'Começa amanhã.'
      : `Começa em ${progress.daysUntilStart} dias.`;
  }
  if (status === 'REACHED') {
    return `Meta alcançada em ${dayLabel(progress.reachedDay!)}.`;
  }
  if (status === 'CLOSED') {
    return `${plan.year} fechou com ${number(done)} de ${number(plan.targetWorkouts)} treinos.`;
  }
  const rest = `${remaining === 1 ? 'Falta' : 'Faltam'} ${number(remaining)}, média de ${number(neededPerWeek!, 1)} por semana até dezembro.`;
  if (difference === 0) return `No ritmo da meta. ${rest}`;
  const gap = plural(Math.abs(difference), 'treino', 'treinos');
  return `${gap} ${difference > 0 ? 'à frente' : 'atrás'} do ritmo da meta. ${rest}`;
}

export function PlanProgressSummary({ progress }: { progress: PlanProgress }) {
  const { plan, done, lifts, status } = progress;
  const unit = (metric: string) => (metric === 'LOAD' ? 'kg' : 'reps');
  return (
    <div className="tita-plan-progress" data-testid="plan-progress">
      <h3>
        {status === 'UPCOMING' ? (
          <>
            {number(plan.targetWorkouts)} <span>treinos em {plan.year}</span>
          </>
        ) : (
          <>
            {number(done)} <span>de {number(plan.targetWorkouts)} treinos</span>
          </>
        )}
      </h3>
      <p>{planSentence(progress)}</p>
      <YearBar year={plan.year} weeks={progress.weeks} planned={progress.plannedWeeks} />
      {lifts.length > 0 && (
        <ul>
          {lifts.map((lift) => (
            <li key={lift.exerciseId}>
              <span>{builtinExerciseName(lift.exerciseId, lift.exerciseName)}</span>
              <strong>
                {number(lift.current, 2)}
                {lift.reachedDay === null ? (
                  <>
                    {' '}
                    <small>
                      de {number(lift.target, 2)} {unit(lift.metric)}
                    </small>
                  </>
                ) : (
                  <small> {unit(lift.metric)}, alcançada</small>
                )}
              </strong>
              <i aria-hidden="true">
                <i style={{ width: `${lift.fraction * 100}%` }} />
              </i>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
