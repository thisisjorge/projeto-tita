import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { builtinExerciseName } from '../../data/builtin-display.js';
import { ProgressEngine, type ExerciseProgressSummary } from '../../domain/analytics/index.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise } from '../../exercise-3d/media.js';
import { loadTrainingWeek } from '../../services/consistency-service.js';
import {
  EmptyState,
  Field,
  LoadingFallback,
  SimpleLineChart,
  StatusBanner,
} from '../../ui/components/index.js';
import { SectionNav } from '../../ui/components/SectionNav.js';
import { formatDuration, formatKg } from '../../ui/set-format.js';
import { useImport } from '../import/ImportProvider.js';
import { plural } from '../year/format.js';
import './progress.css';

const RANGES = [
  { label: '3 meses', days: 91 },
  { label: '1 ano', days: 365 },
  { label: 'Tudo', days: 0 },
] as const;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

type Progress = ExerciseProgressSummary & { readonly name: string };

/** Peso quando há carga registrada; senão repetições ou tempo. */
function measureOf({ exerciseId, personalBests }: Progress) {
  const loaded = personalBests.heaviestWeightKg > 0;
  const timed = !loaded && isTimedExercise(exerciseId);
  return {
    label: loaded ? 'Maior carga' : timed ? 'Maior tempo' : 'Mais repetições',
    unit: loaded ? 'kg' : timed ? 's' : 'reps',
    pick: (point: Progress['historyPoints'][number]) =>
      loaded ? point.maxWeightKg : point.maxReps,
    show: (value: number) =>
      loaded ? formatKg(value) : timed ? formatDuration(value) : `${value} reps`,
  };
}

/** Uma pergunta por exercício: a carga está subindo? */
export const ProgressView: React.FC = () => {
  const navigate = useNavigate();
  const { version } = useImport();
  const [all, setAll] = useState<readonly Progress[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let live = true;
    loadTrainingWeek()
      .then(({ snapshots }) => {
        if (!live) return;
        const progress = ProgressEngine.getUniqueExercises(snapshots)
          .map(({ id }) => ProgressEngine.extractExerciseProgress(snapshots, id))
          .map((item) => ({
            ...item,
            name: builtinExerciseName(item.exerciseId, item.exerciseName),
            historyPoints: item.historyPoints.filter((point) => point.workingSetsCount > 0),
          }))
          .filter((item) => item.historyPoints.length > 0)
          .sort((a, b) => (b.lastSessionDate ?? '').localeCompare(a.lastSessionDate ?? ''));
        setAll(progress);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [version]);

  const shown = all?.filter(({ name }) => fold(name).includes(fold(search))) ?? [];
  const wide = typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1025px)').matches;
  const current =
    all?.find(({ exerciseId }) => exerciseId === selected) ?? (wide ? shown[0] : undefined);

  return (
    <div className="tita-stack tita-progress">
      <h1 className="tita-page-title">Cargas</h1>
      <SectionNav />
      {failed && <StatusBanner type="error" message="Não foi possível abrir suas cargas." />}
      {!all && !failed && <LoadingFallback message="Carregando cargas..." />}
      {all?.length === 0 && (
        <EmptyState
          exerciseId="00000000-0000-4000-8000-000000000030"
          title="Suas cargas aparecem depois do primeiro treino"
          description="Cada exercício ganha uma linha com a carga de cada dia e a sua melhor marca."
          action={{ label: 'Ir para o treino', onClick: () => navigate('/') }}
        />
      )}
      {all && all.length > 0 && (
        <div className="tita-progress__columns">
          <div className="tita-progress__list">
            {all.length > 6 && (
              <Field
                label="Buscar exercício"
                hideLabel
                type="search"
                placeholder="Buscar exercício"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
            <ul>
              {shown.map((item) => {
                const { pick, show } = measureOf(item);
                const values = item.historyPoints.map(pick);
                const change = values.at(-1)! - values[0]!;
                const open = item === current;
                return (
                  <li key={item.exerciseId}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setSelected(open && !wide ? null : item.exerciseId)}
                      data-testid={`progress-exercise-${item.exerciseId}`}
                    >
                      <ExerciseThumb exerciseId={item.exerciseId} />
                      <span>
                        <strong>{item.name}</strong>
                        <span>{plural(values.length, 'treino', 'treinos')}</span>
                      </span>
                      <span className="tita-progress__now">
                        <strong>{show(values.at(-1)!)}</strong>
                        {change !== 0 && (
                          <span data-up={change > 0 || undefined}>
                            {change > 0 ? '+' : '-'}
                            {show(Math.abs(change))}
                          </span>
                        )}
                      </span>
                    </button>
                    {open && !wide && <Detail key={item.exerciseId} item={item} />}
                  </li>
                );
              })}
            </ul>
            {shown.length === 0 && <p>Nenhum exercício com “{search}”.</p>}
          </div>
          {wide && current && <Detail key={current.exerciseId} item={current} titled />}
        </div>
      )}
    </div>
  );
};

function Detail({ item, titled = false }: { item: Progress; titled?: boolean }) {
  const [range, setRange] = useState<number>(0);
  const { label, unit, pick, show } = measureOf(item);
  const since = range ? Date.now() - range * 86_400_000 : 0;
  const points = item.historyPoints.filter((point) => Date.parse(point.date) >= since);
  const best = item.historyPoints.reduce((a, b) => (pick(b) > pick(a) ? b : a));
  const { mostRepsAtWeight, bestSessionVolumeKg, bestSessionVolumeDate } = item.personalBests;
  return (
    <section className="tita-progress__detail" data-testid="progress-detail">
      {titled && <h2>{item.name}</h2>}
      <div className="tita-segmented" role="group" aria-label="Período">
        {RANGES.map(({ label: text, days }) => (
          <button
            key={days}
            type="button"
            aria-pressed={range === days}
            onClick={() => setRange(days)}
          >
            {text}
          </button>
        ))}
      </div>
      {points.length === 0 ? (
        <p>Nenhum treino deste exercício no período.</p>
      ) : (
        <SimpleLineChart
          data={points.map((point) => ({
            label: shortDate(point.date),
            value: pick(point),
            date: point.date,
            isPR: point === best,
          }))}
          unit={unit}
          ariaLabel={`${label} de ${item.name} em cada treino`}
        />
      )}
      <dl className="tita-facts">
        <div>
          <dt>{label}</dt>
          <dd>
            {show(pick(best))} <small>em {shortDate(best.date)}</small>
          </dd>
        </div>
        {unit === 'kg' && mostRepsAtWeight && (
          <div>
            <dt>Mais repetições</dt>
            <dd>
              {mostRepsAtWeight.reps} <small>com {formatKg(mostRepsAtWeight.weightKg)}</small>
            </dd>
          </div>
        )}
        {unit === 'kg' && bestSessionVolumeKg > 0 && (
          <div>
            <dt>Maior carga somada em um treino</dt>
            <dd>
              {formatKg(Math.round(bestSessionVolumeKg))}{' '}
              <small>em {shortDate(bestSessionVolumeDate!)}</small>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
