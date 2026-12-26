import React, { useState } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { WeightComparison, YearReview } from '../../domain/year/index.js';
import { Button } from '../../ui/components/Button.js';
import { YearBar } from './YearBar.js';
import { iconGrid } from './geometry.js';
import { WEIGHT_SHAPES } from './weight-shapes.js';
import { comparisonSentence } from './year-card.js';
import {
  MONTHS,
  WEEKDAY_NAMES,
  dayLabel,
  durationParts,
  number,
  plural,
  weightLabel,
} from './format.js';

export type SceneId =
  'opening' | 'totals' | 'streak' | 'weight' | 'records' | 'favorite' | 'poster';

/** Only the scenes that the saved workouts can support. */
export function availableScenes(review: YearReview, comparisons: number): SceneId[] {
  if (review.workouts === 0) return [];
  const scenes: [SceneId, boolean][] = [
    ['opening', true],
    ['totals', true],
    ['streak', review.activeWeeks > 1],
    ['weight', comparisons > 0],
    ['records', review.topLifts.length > 0],
    ['favorite', review.favorite !== null],
    ['poster', true],
  ];
  return scenes.filter(([, show]) => show).map(([id]) => id);
}

const Big = ({ children, unit }: { children: React.ReactNode; unit?: string }) => (
  <p className="tita-year__big">
    <strong>{children}</strong>
    {unit && <span>{unit}</span>}
  </p>
);

/** Every scene has exactly one heading, which receives focus when the scene changes. */
const Heading = ({ children }: { children: React.ReactNode }) => (
  <h1 tabIndex={-1} className="tita-year__heading">
    {children}
  </h1>
);

export function OpeningScene({ review }: { review: YearReview }) {
  const { firstDay, lastDay, workouts } = review;
  return (
    <>
      <Heading>Seu ano de treino{review.ongoing ? ' até aqui' : ''}</Heading>
      <p className="tita-year__numeral">{review.year}</p>
      <YearBar year={review.year} weeks={review.weeks} animate />
      <p className="tita-year__note">
        Cada anilha é uma semana. Quanto mais alta, mais treinos você fez nela.
      </p>
      <p className="tita-year__lead">
        {workouts === 1 || firstDay === lastDay
          ? `Começou em ${dayLabel(firstDay!)}.`
          : `De ${dayLabel(firstDay!)} a ${dayLabel(lastDay!)}.`}
      </p>
    </>
  );
}

const list = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

function monthsSentence({ months, topMonths }: YearReview): string {
  if (topMonths.length === 0) return 'Treinos por mês.';
  const names = list.format(topMonths.map((month) => MONTHS[month]!));
  const count = plural(months[topMonths[0]!]!, 'treino', 'treinos');
  return topMonths.length === 1
    ? `O mês mais cheio foi ${names}, com ${count}.`
    : `Os meses mais cheios foram ${names}, com ${count} cada.`;
}

export function TotalsScene({ review }: { review: YearReview }) {
  const duration = durationParts(review.durationMs);
  const tallest = Math.max(...review.months);
  const showMonths = review.months.filter(Boolean).length > 1;
  return (
    <>
      <Heading>Ao todo</Heading>
      <Big unit={review.workouts === 1 ? 'treino' : 'treinos'}>{number(review.workouts)}</Big>
      <dl className="tita-year__facts">
        {duration && (
          <div>
            <dd>{duration.value}</dd>
            <dt>{duration.unit} de treino</dt>
          </div>
        )}
        <div>
          <dd>{number(review.workingSets)}</dd>
          <dt>{review.workingSets === 1 ? 'série' : 'séries'} de trabalho</dt>
        </div>
        <div>
          <dd>{number(review.reps)}</dd>
          <dt>{review.reps === 1 ? 'repetição' : 'repetições'}</dt>
        </div>
      </dl>
      {showMonths && (
        <figure className="tita-year__months">
          <div aria-hidden="true">
            {review.months.map((count, month) => (
              <span key={month} className={review.topMonths.includes(month) ? 'is-top' : undefined}>
                <b>{count || ''}</b>
                <i style={{ height: `${(count / tallest) * 100}%` }} />
                <small>{MONTHS[month]!.slice(0, 1).toUpperCase()}</small>
              </span>
            ))}
          </div>
          <figcaption>{monthsSentence(review)}</figcaption>
        </figure>
      )}
    </>
  );
}

export function StreakScene({ review }: { review: YearReview }) {
  const streak = review.streak && review.streak.length > 1 ? review.streak : null;
  return (
    <>
      <Heading>Constância</Heading>
      {streak ? (
        <Big unit="semanas seguidas com treino">{number(streak.length)}</Big>
      ) : (
        <Big unit="semanas com treino">{number(review.activeWeeks)}</Big>
      )}
      <div className="tita-year__tall-bar">
        <YearBar year={review.year} weeks={review.weeks} highlight={streak ?? undefined} animate />
      </div>
      {streak && (
        <p className="tita-year__lead">
          Sua maior sequência foi de {dayLabel(streak.fromDay)} a{' '}
          {dayLabel(Math.min(streak.toDay, review.lastDay!))}.
        </p>
      )}
      <ul className="tita-year__lines">
        <li>
          {review.activeWeeks === review.weeksSinceFirst
            ? `Nenhuma das ${review.weeksSinceFirst} semanas ficou sem treino desde que você começou o ano.`
            : `Desde o primeiro treino do ano, ${review.activeWeeks} de ${review.weeksSinceFirst} semanas tiveram treino.`}
        </li>
        {review.topWeekday && (
          <li>
            Seu dia mais comum é {WEEKDAY_NAMES[review.topWeekday.index]}:{' '}
            {plural(review.topWeekday.workouts, 'treino', 'treinos')}.
          </li>
        )}
      </ul>
    </>
  );
}

const BOX = { width: 340, height: 210, gap: 7 };

function WeightIcons({ comparison }: { comparison: WeightComparison }) {
  const shape = WEIGHT_SHAPES[comparison.reference.id];
  const grid = iconGrid(
    comparison.count,
    shape.width / shape.height,
    BOX.width,
    BOX.height,
    BOX.gap,
  );
  const scale = grid.width / shape.width;
  const bottom = Math.max(...grid.items.map(({ y }) => y)) + grid.height;
  return (
    <svg
      className="tita-year__icons"
      viewBox={`0 0 ${BOX.width} ${bottom}`}
      aria-hidden="true"
      focusable="false"
    >
      {grid.items.map(({ x, y, fill }, index) => (
        <g key={index} transform={`translate(${x} ${y}) scale(${scale})`}>
          {fill < 1 && <path d={shape.path} fillRule="evenodd" opacity="0.22" />}
          <path
            d={shape.path}
            fillRule="evenodd"
            style={
              fill < 1
                ? {
                    clipPath: `polygon(0 0, ${fill * shape.width}px 0, ${fill * shape.width}px ${shape.height}px, 0 ${shape.height}px)`,
                  }
                : undefined
            }
          />
        </g>
      ))}
    </svg>
  );
}

export function WeightScene({
  review,
  comparisons,
  selected,
  onSelect,
}: {
  review: YearReview;
  comparisons: readonly WeightComparison[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const comparison = comparisons[selected]!;
  const next = comparisons[(selected + 1) % comparisons.length]!;
  return (
    <>
      <Heading>Peso levantado</Heading>
      <Big unit="kg">{number(review.volumeKg)}</Big>
      <p className="tita-year__note">
        Soma de carga vezes repetições das séries de trabalho.
        {review.hasUnloadedSets && ' Séries sem carga anotada ficam de fora.'}
      </p>
      <div aria-live="polite">
        <p className="tita-year__lead">
          {`É o peso de ${comparisonSentence(comparison)}, com ${weightLabel(comparison.reference.kg)} cada.`}
        </p>
      </div>
      <WeightIcons comparison={comparison} />
      {comparisons.length > 1 && (
        <button
          type="button"
          className="tita-year__swap"
          onClick={() => onSelect((selected + 1) % comparisons.length)}
        >
          Contar em {next.reference.short}
        </button>
      )}
    </>
  );
}

export function RecordsScene({ review }: { review: YearReview }) {
  const lifts = review.topLifts.slice(0, 4);
  const heaviest = Math.max(...lifts.map(({ toKg }) => toKg));
  return (
    <>
      <Heading>Recordes de carga</Heading>
      <Big unit={review.loadRecords === 1 ? 'vez' : 'vezes'}>{number(review.loadRecords)}</Big>
      <p className="tita-year__lead">
        em que você passou da maior carga que já tinha anotado num exercício.
      </p>
      <ol className="tita-year__records">
        {lifts.map((lift) => (
          <li key={lift.exerciseId}>
            <span>{builtinExerciseName(lift.exerciseId, lift.exerciseName)}</span>
            <strong>
              {number(lift.fromKg, 2)} <span aria-hidden="true">→</span>
              <span className="sr-only">para</span> {number(lift.toKg, 2)} kg
            </strong>
            <i aria-hidden="true" style={{ width: `${(lift.toKg / heaviest) * 100}%` }}>
              <i style={{ width: `${(lift.fromKg / lift.toKg) * 100}%` }} />
            </i>
          </li>
        ))}
      </ol>
      <p className="tita-year__note">
        Partindo da sua melhor carga antes de {review.year} ou, sem histórico anterior, da primeira
        sessão do ano.
      </p>
    </>
  );
}

function LoadLine({ loads }: { loads: readonly number[] }) {
  const min = Math.min(...loads);
  const max = Math.max(...loads);
  const x = (index: number) => 6 + (index / (loads.length - 1)) * 328;
  const y = (value: number) => 112 - ((value - min) / (max - min)) * 100;
  const path = loads
    .map((value, index) => (index === 0 ? `M${x(0)} ${y(value)}` : `H${x(index)}V${y(value)}`))
    .join('');
  const best = loads.indexOf(max);
  return (
    <figure className="tita-year__line">
      <svg viewBox="0 0 340 120" aria-hidden="true">
        <path d={path} />
        <rect x={x(best) - 5} y={y(max) - 5} width="10" height="10" />
      </svg>
      <figcaption>
        Maior carga de cada treino, de {number(loads[0]!, 2)} kg no primeiro a {number(max, 2)} kg
        no melhor.
      </figcaption>
    </figure>
  );
}

export function FavoriteScene({ review }: { review: YearReview }) {
  const favorite = review.favorite!;
  const varied = favorite.loads.length > 2 && new Set(favorite.loads).size > 1;
  const muscles = review.muscles.slice(0, 3);
  const share = muscles.reduce((sum, { percentage }) => sum + percentage, 0);
  return (
    <>
      <Heading>O que você mais fez</Heading>
      <p className="tita-year__name">
        {builtinExerciseName(favorite.exerciseId, favorite.exerciseName)}
      </p>
      <p className="tita-year__lead">
        Em {plural(favorite.sessions, 'treino', 'treinos')}, com{' '}
        {plural(favorite.sets, 'série', 'séries')} de trabalho.
      </p>
      {varied && <LoadLine loads={favorite.loads} />}
      {review.muscles.length > 3 && (
        <p className="tita-year__lead">
          {list.format(muscles.map(({ muscle }, i) => (i ? muscle.toLowerCase() : muscle)))} ficaram
          com {number(share)}% das suas séries.
        </p>
      )}
    </>
  );
}

export function PosterScene({
  review,
  preview,
  failed,
  canShare,
  canSave,
  onSave,
  onShare,
  onPlan,
  planLabel,
}: {
  review: YearReview;
  preview: string | null;
  failed: boolean;
  canShare: boolean;
  canSave: boolean;
  onSave: () => string;
  onShare: () => Promise<string>;
  onPlan: () => void;
  planLabel: string;
}) {
  const [message, setMessage] = useState('');
  return (
    <>
      <Heading>Seu cartaz de {review.year}</Heading>
      <div className="tita-year__poster">
        {preview ? (
          <img
            src={preview}
            alt={`Cartaz com ${plural(review.workouts, 'treino', 'treinos')}, ${number(review.volumeKg)} kg levantados e ${plural(review.loadRecords, 'recorde', 'recordes')} de carga em ${review.year}.`}
          />
        ) : (
          <p role="status">
            {failed ? 'Este navegador não conseguiu montar a imagem.' : 'Montando a imagem…'}
          </p>
        )}
      </div>
      <div className="tita-year__actions">
        {canSave && (
          <Button disabled={!preview} onClick={() => setMessage(onSave())}>
            Salvar imagem
          </Button>
        )}
        {canShare && (
          <Button
            variant={canSave ? 'secondary' : 'primary'}
            disabled={!preview}
            onClick={() => void onShare().then(setMessage)}
          >
            Compartilhar
          </Button>
        )}
        <Button variant="secondary" onClick={onPlan}>
          {planLabel}
        </Button>
      </div>
      <p className="tita-year__note" role="status">
        {message || 'A imagem é feita no aparelho e só sai daqui se você enviar.'}
      </p>
    </>
  );
}
