import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dayOfIso, isoDay } from '../../domain/consistency.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { WEEKDAYS, routineDisplayTitle } from '../../domain/weekday.js';
import { dayParts, weekdayIndex } from '../../domain/year/calendar.js';
import { loadTrainingWeek, type TrainingWeek } from '../../services/consistency-service.js';
import { HistoryService } from '../../services/history-service.js';
import { Button, EmptyState, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { CheckIcon } from '../../ui/components/icons.js';
import { SectionNav } from '../../ui/components/SectionNav.js';
import { WorkoutSessionDetailDialog } from '../history/WorkoutSessionDetailDialog.js';
import { useImport } from '../import/ImportProvider.js';
import { YearHomeSection } from '../year/YearHomeSection.js';
import { dayLabel, plural } from '../year/format.js';
import { MonthCalendar } from './MonthCalendar.js';
import { PairConsistency, type PersonConsistency } from './PairConsistency.js';
import { useGroup } from './use-group.js';
import { WeekStrip } from './WeekStrip.js';
import { streakSentence, weekSentence } from './format.js';
import './consistency.css';

export const ConsistencyView: React.FC<{ partner?: PersonConsistency }> = ({ partner }) => {
  const navigate = useNavigate();
  const { version } = useImport();
  const group = useGroup();
  const [week, setWeek] = useState<TrainingWeek | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [opened, setOpened] = useState<WorkoutSnapshot | null>(null);

  const load = useCallback(async () => {
    try {
      setWeek(await loadTrainingWeek());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load, version]);

  if (failed)
    return (
      <StatusBanner
        type="error"
        message="Não foi possível abrir seus dias."
        action={{ label: 'Tentar de novo', onClick: () => void load() }}
      />
    );
  if (!week) return <LoadingFallback message="Carregando seus dias..." />;

  const { constancia, isPlanned, dayOf, plan, snapshots } = week;
  const today = dayOf(new Date().toISOString());
  const workoutsOn = (day: number) =>
    snapshots.filter((snapshot) => dayOf(snapshot.startedAt) === day);
  const routinesOn = (day: number) =>
    isPlanned(day) ? plan.filter((routine) => routine.weekday === WEEKDAYS[weekdayIndex(day)]) : [];
  const weekOf = (day: number) =>
    constancia.semanas.find(({ inicio }) => inicio === isoDay(day - weekdayIndex(day)));
  const stateOf = (day: number) => {
    if (workoutsOn(day).length) return 'done';
    // Semana já cumprida em outro dia: o que ficou para trás não é pendência.
    if (day < today && (weekOf(day)?.cumprida || !weekOf(day))) return 'rest';
    return routinesOn(day).length ? 'planned' : 'rest';
  };
  const firstDay = Math.min(today, ...constancia.dias.map(({ data }) => dayOfIso(data)));
  const choose = (day: number) => {
    const workouts = workoutsOn(day);
    setSelected(day);
    if (workouts.length === 1) setOpened(workouts[0]!);
  };
  const streak = streakSentence(constancia);
  const hasDays = snapshots.length > 0 || plan.length > 0;

  return (
    <div className="tita-stack tita-consistency" data-wide={hasDays || undefined}>
      <h1 className="tita-page-title">Constância</h1>
      <SectionNav />
      {!hasDays ? (
        <EmptyState
          exerciseId="3d-dumbbell-shrug"
          title="Seus dias aparecem aqui"
          description="Marque os dias das suas rotinas e o calendário mostra o que foi planejado e o que foi feito."
          action={{ label: 'Ver rotinas', onClick: () => navigate('/routines') }}
        />
      ) : (
        <div className="tita-consistency__main">
          <section className="tita-consistency__week" data-testid="consistency-week">
            <p>
              <strong>{constancia.semana.feitos}</strong>
              {constancia.semana.planejados > 0 && (
                <span>de {constancia.semana.planejados} nesta semana</span>
              )}
              {constancia.semana.planejados === 0 && (
                <span>{constancia.semana.feitos === 1 ? 'dia' : 'dias'} nesta semana</span>
              )}
            </p>
            {streak && (
              <p className="tita-muted" data-testid="consistency-streak">
                {streak}
                {constancia.melhorSequencia > constancia.sequencia &&
                  `. A maior foi de ${constancia.melhorSequencia}`}
                .
              </p>
            )}
            <WeekStrip constancia={constancia} isPlanned={isPlanned} today={today} />
          </section>
          <MonthCalendar
            today={today}
            firstDay={firstDay}
            renderDay={(day) => {
              const state = stateOf(day);
              const names =
                state === 'done'
                  ? workoutsOn(day).map(({ title }) => title)
                  : routinesOn(day).map(({ name, weekday }) => routineDisplayTitle(name, weekday));
              const text = { done: 'treinou', planned: 'planejado', rest: 'descanso' }[state];
              return (
                <button
                  key={day}
                  type="button"
                  className="tita-day"
                  data-state={state}
                  data-today={day === today || undefined}
                  aria-pressed={selected === day}
                  disabled={state === 'rest'}
                  aria-label={[dayLabel(day), text, ...names].join(', ')}
                  data-testid={`day-${isoDay(day)}`}
                  onClick={() => choose(day)}
                >
                  {dayParts(day).day}
                </button>
              );
            }}
            renderWeek={(monday) => {
              const summary = weekOf(monday);
              if (!summary || (summary.planejados === 0 && summary.feitos === 0)) return <span />;
              return (
                <span className="tita-month__week" data-met={summary.cumprida || undefined}>
                  <span aria-hidden="true">
                    {summary.feitos}
                    {summary.planejados > 0 && `/${summary.planejados}`}
                    {summary.cumprida && <CheckIcon size={16} strokeWidth={3} />}
                  </span>
                  <span className="sr-only">
                    Na semana: {weekSentence(summary)}
                    {summary.cumprida && ', cumprida'}
                  </span>
                </span>
              );
            }}
          />
          <ul className="tita-legend" aria-label="Legenda">
            <li data-state="done">Treinou</li>
            <li data-state="planned">Planejado</li>
            <li data-state="rest">Descanso</li>
          </ul>
          {selected !== null && (workoutsOn(selected).length > 1 || selected >= today) && (
            <section className="tita-consistency__day" aria-live="polite">
              <h2>{dayLabel(selected)}</h2>
              {workoutsOn(selected).map((snapshot) => (
                <Button key={snapshot.id} variant="secondary" onClick={() => setOpened(snapshot)}>
                  {snapshot.title}
                </Button>
              ))}
              {workoutsOn(selected).length === 0 &&
                routinesOn(selected).map((routine) => (
                  <p key={routine.id}>
                    <strong>{routineDisplayTitle(routine.name, routine.weekday)}</strong>,{' '}
                    {plural(routine.exercises.length, 'exercício', 'exercícios')}
                  </p>
                ))}
            </section>
          )}
          <p className="tita-muted tita-consistency__rule">
            A conta é por semana: treino feito em outro dia da mesma semana vale igual, e dia sem
            rotina é descanso.
          </p>
        </div>
      )}
      <div className="tita-consistency__side">
        {(partner ? [partner] : group).map((person, index) => (
          <PairConsistency
            key={index}
            me={{ nome: 'Você', constancia }}
            partner={person}
            today={today}
          />
        ))}
        <YearHomeSection always />
      </div>
      <WorkoutSessionDetailDialog
        snapshot={opened}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
        onRenamed={(renamed) => {
          setOpened((current) => (current?.id === renamed.id ? renamed : current));
          void load();
        }}
        onDelete={async (id) => {
          await new HistoryService().deleteSnapshot(id);
          await load();
        }}
      />
    </div>
  );
};
