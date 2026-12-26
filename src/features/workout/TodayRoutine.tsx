import React, { Suspense, lazy, useEffect, useState } from 'react';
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

/** Quem pediu economia de dados fica com a imagem parada. */
const savesData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** O treino do dia no palco: o exercício escolhido aparece grande, em 3D, em qualquer tela. */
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
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [live, setLive] = useState(false);
  // O texto e o botão aparecem primeiro. O modelo entra logo depois.
  useEffect(() => {
    if (still || savesData()) return;
    const timer = window.setTimeout(() => setLive(true), 350);
    return () => window.clearTimeout(timer);
  }, [still]);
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
      {shown && (
        <div className="tita-today__stage">
          {live ? (
            <Suspense fallback={<ExerciseThumb exerciseId={shown.exerciseId} eager />}>
              <Exercise3D
                key={shown.exerciseId}
                exerciseId={shown.exerciseId}
                name={nameOf(shown.exerciseId)}
                stageOnly
              />
            </Suspense>
          ) : (
            <ExerciseThumb exerciseId={shown.exerciseId} eager />
          )}
        </div>
      )}
      <ol>
        {routine.exercises.map((slot, index) => (
          <li key={slot.id}>
            <button
              type="button"
              aria-pressed={index === selected}
              onClick={(event) => {
                setSelected(index);
                event.currentTarget.scrollIntoView({
                  block: 'nearest',
                  inline: 'center',
                  behavior: still ? 'auto' : 'smooth',
                });
              }}
            >
              <ExerciseThumb exerciseId={slot.exerciseId} />
              <span>
                <strong>{nameOf(slot.exerciseId)}</strong>
                <span>{formatPlan(slot.sets, isTimedExercise(slot.exerciseId))}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
