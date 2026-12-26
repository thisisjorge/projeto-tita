import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { builtinRoutineName } from '../../data/builtin-display.js';
import type { WeeklyReview } from '../../domain/analytics/types.js';
import type { Routine } from '../../domain/entities/routine.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import {
  isOptionalRoutine,
  localWeekday,
  routineDisplayTitle,
  WEEKDAY_SHORT,
} from '../../domain/weekday.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { IdbProgramRepository } from '../../repositories/indexeddb/idb-program-repository.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { HistoryService } from '../../services/history-service.js';
import { RoutineService } from '../../services/routine-service.js';
import { Button, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { PlayIcon } from '../../ui/components/icons.js';
import { YearHomeSection } from '../year/YearHomeSection.js';
import './home.css';

interface HomeData {
  latest?: WorkoutSnapshot;
  week: WeeklyReview;
  routines: Routine[];
  templates: Record<string, string>;
}

/** Tela inicial: o treino de hoje primeiro, depois a semana e o último treino. */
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
  const [data, setData] = useState<HomeData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    const history = new HistoryService();
    Promise.all([
      history.getHistory({ pageSize: 1 }),
      history.getWeeklyReview(),
      new RoutineService().getRoutines(),
      new IdbProgramRepository(getAppDatabase()).getAll(),
    ])
      .then(([recent, week, routines, programs]) => {
        if (mounted)
          setData({
            latest: recent.pagination.items[0],
            week,
            routines,
            templates: Object.fromEntries(
              programs.map((program) => [program.id, program.templateRef ?? '']),
            ),
          });
      })
      .catch(() => {
        if (mounted) setLoadFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const today = localWeekday(new Date());
  const todays = data?.routines.filter((routine) => routine.weekday === today) ?? [];
  const others = data?.routines.filter((routine) => routine.weekday !== today) ?? [];
  const titleOf = (routine: Routine) =>
    routineDisplayTitle(
      builtinRoutineName(data?.templates[routine.programId ?? ''], routine.name),
      routine.weekday,
    );
  const isNew = data !== null && data.routines.length === 0 && !data.latest;

  return (
    <div className="tita-home" data-testid="no-active-workout-view">
      {error && <StatusBanner type="error" message={error} onDismiss={onDismissError} />}
      <header>
        <h1 className="tita-page-title">
          {new Date().toLocaleDateString('pt-BR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </h1>
        {data && !isNew && todays.length === 0 && <p>Nenhuma rotina marcada para hoje.</p>}
        {todays.length > 1 && <p>Há {todays.length} rotinas para hoje.</p>}
        {isNew && <p>Escolha uma ficha pronta ou monte o treino na hora.</p>}
      </header>

      {isNew && (
        <div className="tita-home__line-up" aria-hidden="true">
          {['00000000-0000-4000-8000-000000000019', 'bench-press', 'lat-pulldown'].map((id) => (
            <ExerciseThumb key={id} exerciseId={id} eager />
          ))}
        </div>
      )}

      {todays.map((routine) => (
        <section key={routine.id} className="tita-home__today">
          <h2>{titleOf(routine)}</h2>
          <p>
            {routine.exercises.length} {routine.exercises.length === 1 ? 'exercício' : 'exercícios'}
            {isOptionalRoutine(routine) && ', opcional'}
          </p>
          <div className="tita-home__line-up" aria-hidden="true">
            {routine.exercises.slice(0, 6).map((slot) => (
              <ExerciseThumb key={slot.id} exerciseId={slot.exerciseId} eager />
            ))}
          </div>
          <Button
            size="lg"
            onClick={() => onStartRoutine(routine)}
            disabled={startDisabled}
            data-testid="start-today-routine-button"
            leftIcon={<PlayIcon size={20} />}
          >
            Começar {titleOf(routine)}
          </Button>
        </section>
      ))}

      <div className="tita-home__actions">
        <Button
          size="lg"
          variant={todays.length ? 'secondary' : 'primary'}
          onClick={onStart}
          disabled={startDisabled}
          data-testid="start-workout-button"
        >
          Montar treino agora
        </Button>
        {isNew && (
          <Button size="lg" variant="secondary" onClick={() => navigate('/onboarding')}>
            Escolher ficha pronta
          </Button>
        )}
      </div>

      {others.length > 0 && (
        <section>
          <h2>{todays.length ? 'Outras rotinas' : 'Suas rotinas'}</h2>
          <ul className="tita-home__routines">
            {others.slice(0, 5).map((routine) => (
              <li key={routine.id}>
                <button type="button" onClick={() => onStartRoutine(routine)}>
                  <ExerciseThumb exerciseId={routine.exercises[0]?.exerciseId ?? ''} />
                  <span>
                    <strong>{titleOf(routine)}</strong>
                    <span>
                      {routine.weekday && `${WEEKDAY_SHORT[routine.weekday]}, `}
                      {routine.exercises.length}{' '}
                      {routine.exercises.length === 1 ? 'exercício' : 'exercícios'}
                    </span>
                  </span>
                  <PlayIcon size={20} />
                  <span className="sr-only">Começar</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <YearHomeSection />

      {loadFailed && (
        <StatusBanner type="error" message="Não foi possível carregar o resumo dos treinos." />
      )}
      {!data && !loadFailed && <LoadingFallback message="Carregando seus treinos..." />}
      {data && !isNew && (
        <div className="tita-home__summary">
          <section>
            <h2>Esta semana</h2>
            <dl className="tita-facts">
              <div>
                <dt>Treinos</dt>
                <dd>{data.week.totalWorkouts}</dd>
              </div>
              <div>
                <dt>Séries</dt>
                <dd>{data.week.totalWorkingSets}</dd>
              </div>
              <div>
                <dt>Volume</dt>
                <dd>{data.week.totalVolumeKg.toLocaleString('pt-BR')} kg</dd>
              </div>
              <div>
                <dt>Tempo</dt>
                <dd>{Math.round(data.week.totalDurationMs / 60000)} min</dd>
              </div>
            </dl>
            <Button variant="ghost" onClick={() => navigate('/progress')}>
              Ver progresso
            </Button>
          </section>
          {data.latest && (
            <section>
              <h2>Último treino</h2>
              <p>
                <strong>{data.latest.title}</strong>,{' '}
                {new Date(data.latest.completedAt).toLocaleDateString('pt-BR', {
                  day: 'numeric',
                  month: 'long',
                })}
              </p>
              <div className="tita-home__line-up" aria-hidden="true">
                {data.latest.exercises.slice(0, 4).map((exercise, index) => (
                  <ExerciseThumb key={index} exerciseId={exercise.exerciseId} />
                ))}
              </div>
              <Button variant="ghost" onClick={() => navigate('/history')}>
                Ver histórico
              </Button>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
