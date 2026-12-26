import React, { Suspense, lazy, useState } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { Routine } from '../../domain/entities/routine.js';
import { isOptionalRoutine } from '../../domain/weekday.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { Button, PlayIcon } from '../../ui/components/index.js';
import { formatPlan } from '../../ui/set-format.js';
import { useMedia } from '../../ui/use-media.js';
import { plural } from '../year/format.js';

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

/** O treino do dia. No computador, o exercício escolhido na lista aparece grande em 3D ao lado. */
export function TodayRoutine({
  routine,
  title,
  exerciseNames,
  disabled,
  onStart,
}: {
  routine: Routine;
  title: string;
  exerciseNames: Readonly<Record<string, string>>;
  disabled: boolean;
  onStart: () => void;
}) {
  const wide = useMedia('(min-width: 1024px)');
  const [selected, setSelected] = useState(0);
  const nameOf = (id: string) => builtinExerciseName(id, exerciseNames[id] ?? 'Exercício');
  const shown = routine.exercises[selected] ?? routine.exercises[0];
  const sets = routine.exercises.reduce((sum, slot) => sum + slot.sets.length, 0);

  return (
    <section className="tita-today" data-testid="today-routine">
      <div className="tita-today__head">
        <h2>{title}</h2>
        <p>
          {plural(routine.exercises.length, 'exercício', 'exercícios')},{' '}
          {plural(sets, 'série', 'séries')}
          {isOptionalRoutine(routine) && ', opcional'}
        </p>
        <Button
          size="lg"
          onClick={onStart}
          disabled={disabled}
          data-testid="start-today-routine-button"
          leftIcon={<PlayIcon size={20} />}
        >
          Começar treino
        </Button>
      </div>
      {wide && shown && (
        <div className="tita-today__stage">
          <Suspense fallback={<ExerciseThumb exerciseId={shown.exerciseId} eager />}>
            <Exercise3D
              key={shown.exerciseId}
              exerciseId={shown.exerciseId}
              name={nameOf(shown.exerciseId)}
              stageOnly
            />
          </Suspense>
          <p>{nameOf(shown.exerciseId)}</p>
        </div>
      )}
      <ol>
        {routine.exercises.map((slot, index) => {
          const content = (
            <>
              <ExerciseThumb exerciseId={slot.exerciseId} />
              <span>
                <strong>{nameOf(slot.exerciseId)}</strong>
                <span>{formatPlan(slot.sets, isTimedExercise(slot.exerciseId))}</span>
              </span>
            </>
          );
          return (
            <li key={slot.id}>
              {wide ? (
                <button
                  type="button"
                  aria-pressed={index === selected}
                  onClick={() => setSelected(index)}
                >
                  {content}
                </button>
              ) : (
                <div>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
