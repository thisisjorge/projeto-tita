import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { builtinExerciseName, builtinRoutineName } from '../../data/builtin-display.js';
import type { Routine } from '../../domain/entities/routine.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import {
  isOptionalRoutine,
  localWeekday,
  routineDisplayTitle,
  sortRoutinesByWeekday,
  WEEKDAY_LABELS,
} from '../../domain/weekday.js';
import { dayNumber } from '../../domain/year/calendar.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { loadTrainingWeek, type TrainingWeek } from '../../services/consistency-service.js';
import { Button, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { CheckIcon, PlayIcon, UploadIcon } from '../../ui/components/icons.js';
import { formatPlan } from '../../ui/set-format.js';
import { WeekStrip } from '../consistency/WeekStrip.js';
import { streakSentence, weekSentence } from '../consistency/format.js';
import { WorkoutSessionDetailDialog } from '../history/WorkoutSessionDetailDialog.js';
import { useImport } from '../import/ImportProvider.js';
import { LegacyData } from '../settings/LegacyData.js';
import { YearHomeSection } from '../year/YearHomeSection.js';
import { dayLabel, plural } from '../year/format.js';
import './home.css';

/** Tela inicial: o treino de hoje pronto para começar, com a semana logo acima. */
export function HomeTrainingSummary({
  onStart,
  onStartRoutine,
  startDisabled,
  error,
  onDismissError,
}: {
  onStart: () => void;
  onStartRoutine: (routine: Routine) => void;
  startDisabled: boolean;
  error: string | null;
  onDismissError: () => void;
}) {
  const navigate = useNavigate();
  const { pickFile, version } = useImport();
  const [week, setWeek] = useState<TrainingWeek | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [opened, setOpened] = useState<WorkoutSnapshot | null>(null);

  useEffect(() => {
    let live = true;
    loadTrainingWeek()
      .then((loaded) => live && setWeek(loaded))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [version, reload]);

  const now = new Date();
  const today = week?.dayOf(now.toISOString()) ?? dayNumber(now);
  const todays = week?.plan.filter((routine) => routine.weekday === localWeekday(now)) ?? [];
  const others = sortRoutinesByWeekday(
    week?.routines.filter((routine) => !todays.includes(routine)) ?? [],
  );
  // As rotinas do plano atual vêm antes das guardadas.
  others.sort((a, b) => Number(week!.plan.includes(b)) - Number(week!.plan.includes(a)));
  const titleOf = (routine: Routine) =>
    routineDisplayTitle(
      builtinRoutineName(week?.templateRefs[routine.programId ?? ''], routine.name),
      routine.weekday,
    );
  const doneToday = week?.snapshots.filter(
    ({ startedAt }) => week.dayOf(startedAt) === today,
  );
  const lastOf = (routine: Routine) =>
    week?.snapshots
      .filter((snapshot) => snapshot.sourceRoutineId === routine.id)
      .reduce((latest, { startedAt }) => (startedAt > latest ? startedAt : latest), '');
  const isNew = week !== null && week.routines.length === 0 && week.snapshots.length === 0;

  if (!week && !failed) return <LoadingFallback message="Carregando seu treino..." />;

  return (
    <div className="tita-home" data-testid="no-active-workout-view">
      {error && <StatusBanner type="error" message={error} onDismiss={onDismissError} />}
      {failed && <StatusBanner type="error" message="Não foi possível carregar seus treinos." />}

      {isNew ? (
        <section className="tita-home__new">
          <h1 className="tita-page-title">Seu treino, série por série.</h1>
          <p>Traga o treino que você já faz, escolha uma ficha pronta ou monte na hora.</p>
          <div className="tita-home__line-up" aria-hidden="true">
            {['00000000-0000-4000-8000-000000000019', 'bench-press', 'lat-pulldown'].map((id) => (
              <ExerciseThumb key={id} exerciseId={id} eager />
            ))}
          </div>
        </section>
      ) : (
        <header className="tita-home__head">
          <h1 className="tita-page-title">
            {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </h1>
          {week && (
            <button
              type="button"
              className="tita-home__week"
              onClick={() => navigate('/consistency')}
              data-testid="home-week"
            >
              <WeekStrip constancia={week.constancia} isPlanned={week.isPlanned} today={today} />
              <span>
                {[weekSentence(week.constancia.semana), streakSentence(week.constancia)]
                  .filter(Boolean)
                  .join(', ')}
              </span>
              <span className="sr-only">Abrir constância</span>
            </button>
          )}
        </header>
      )}

      {doneToday?.map((snapshot) => (
        <button
          key={snapshot.id}
          type="button"
          className="tita-home__done"
          onClick={() => setOpened(snapshot)}
        >
          <CheckIcon size={24} strokeWidth={2.6} />
          <span>
            <strong>{snapshot.title}</strong>
            <span>Feito hoje, {plural(snapshot.completedSetsCount, 'série', 'séries')}</span>
          </span>
        </button>
      ))}

      {todays
        .filter((routine) => !doneToday?.some((done) => done.sourceRoutineId === routine.id))
        .map((routine) => (
          <section key={routine.id} className="tita-home__today" data-testid="today-routine">
            <h2>{titleOf(routine)}</h2>
            <p>
              {plural(routine.exercises.length, 'exercício', 'exercícios')}
              {isOptionalRoutine(routine) && ', opcional'}
            </p>
            <Button
              size="lg"
              onClick={() => onStartRoutine(routine)}
              disabled={startDisabled}
              data-testid="start-today-routine-button"
              leftIcon={<PlayIcon size={20} />}
            >
              Começar treino
            </Button>
            <ol>
              {routine.exercises.map((slot) => {
                const name = builtinExerciseName(
                  slot.exerciseId,
                  week!.exerciseNames[slot.exerciseId] ?? 'Exercício',
                );
                return (
                  <li key={slot.id}>
                    <ExerciseThumb exerciseId={slot.exerciseId} />
                    <span>
                      <strong>{name}</strong>
                      <span>{formatPlan(slot.sets, isTimedExercise(slot.exerciseId))}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}

      {week && !isNew && todays.length === 0 && !doneToday?.length && week.plan.length > 0 && (
        <p>Hoje não tem rotina marcada.</p>
      )}

      <div className="tita-home__actions">
        {isNew && (
          <>
            <Button
              size="lg"
              onClick={pickFile}
              leftIcon={<UploadIcon size={20} />}
              data-testid="bring-workout-button"
            >
              Trazer meu treino
            </Button>
            <Button size="lg" variant="secondary" onClick={() => navigate('/routines?fichas')}>
              Escolher ficha pronta
            </Button>
          </>
        )}
        <Button
          size="lg"
          variant="secondary"
          onClick={onStart}
          disabled={startDisabled}
          data-testid="start-workout-button"
        >
          Montar treino agora
        </Button>
        {!isNew && (
          <Button
            size="lg"
            variant="secondary"
            onClick={pickFile}
            data-testid="bring-workout-button"
          >
            Trazer meu treino
          </Button>
        )}
      </div>
      {isNew && <LegacyData onMigrated={() => setReload(reload + 1)} />}

      {others.length > 0 && (
        <section>
          <h2>{todays.length ? 'Outras rotinas' : 'Suas rotinas'}</h2>
          <ul className="tita-home__routines">
            {others.slice(0, 6).map((routine) => {
              const last = lastOf(routine);
              return (
                <li key={routine.id}>
                  <button
                    type="button"
                    onClick={() => onStartRoutine(routine)}
                    disabled={startDisabled}
                  >
                    <ExerciseThumb exerciseId={routine.exercises[0]?.exerciseId ?? ''} />
                    <span>
                      <strong>{titleOf(routine)}</strong>
                      <span>
                        {[
                          routine.weekday && WEEKDAY_LABELS[routine.weekday],
                          last && `último em ${dayLabel(dayNumber(new Date(last)))}`,
                          !last && plural(routine.exercises.length, 'exercício', 'exercícios'),
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </span>
                    <PlayIcon size={20} />
                    <span className="sr-only">Começar</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <YearHomeSection />
      <WorkoutSessionDetailDialog
        snapshot={opened}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
      />
    </div>
  );
}
