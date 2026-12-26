import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { builtinExerciseName } from '../../data/builtin-display.js';
import {
  defaultPlanYear,
  weeklySplit,
  yearCalendar,
  dayNumber,
  type PlanLift,
  type PlanOptionId,
  type PlanProposal,
} from '../../domain/year/index.js';
import { YearService, type YearPlanResult } from '../../services/year-service.js';
import { Button, Dialog, MinusIcon, PlusIcon, StatusBanner } from '../../ui/components/index.js';
import { PlanProgressSummary } from './PlanProgressSummary.js';
import { number, plural } from './format.js';
import './plan.css';

interface Draft {
  readonly targetWorkouts: number;
  readonly lifts: readonly (PlanLift & { readonly selected: boolean })[];
}

const OPTION_LABELS: Record<PlanOptionId, string> = {
  KEEP: 'Manter o ritmo',
  MORE: 'Um pouco mais',
  PUSH: 'Mais puxado',
};
/** Without history there is no pace to keep, so the options are plain frequencies. */
const START_LABELS: Record<PlanOptionId, string> = {
  KEEP: '1 por semana',
  MORE: '2 por semana',
  PUSH: '3 por semana',
};

const unit = (metric: PlanLift['metric']) => (metric === 'LOAD' ? 'kg' : 'reps');

function draftFrom({ proposal, progress }: YearPlanResult): Draft {
  if (progress) {
    const chosen = progress.plan.lifts;
    return {
      targetWorkouts: progress.plan.targetWorkouts,
      lifts: [
        ...chosen.map((lift) => ({ ...lift, selected: true })),
        ...proposal.lifts
          .filter(({ exerciseId }) => !chosen.some((lift) => lift.exerciseId === exerciseId))
          .map((lift) => ({ ...lift, selected: false })),
      ],
    };
  }
  const suggested = proposal.options.find(({ id }) => id === proposal.suggested);
  return {
    targetWorkouts: (suggested ?? proposal.options[0]!).targetWorkouts,
    lifts: proposal.lifts.map((lift, index) => ({ ...lift, selected: index < 3 })),
  };
}

/** Lays the total out over the weeks that are left, in whole workouts. */
function splitSentence(target: number, proposal: PlanProposal, now: Date): string {
  const { firstDay, lastDay } = yearCalendar(proposal.year);
  const daysLeft = lastDay - Math.max(firstDay, dayNumber(now)) + 1;
  const weeks = Math.max(1, Math.round(daysLeft / 7));
  const left = target - proposal.done;
  if (left <= 0) return 'Você já fez esse total no ano.';
  const { base, baseWeeks, heavier } = weeklySplit(left, weeks);
  const inWeeks = (count: number) => plural(count, 'semana', 'semanas');
  if (base === 0) return `Dá 1 treino em ${heavier} das ${weeks} semanas.`;
  if (heavier === 0) return `Dá ${plural(base, 'treino', 'treinos')} por semana.`;
  return `Dá ${plural(base, 'treino', 'treinos')} por semana em ${inWeeks(baseWeeks)} e ${base + 1} em ${heavier === 1 ? 'outra' : `outras ${heavier}`}.`;
}

function paceSentence({ pace }: PlanProposal): string {
  if (!pace) {
    return 'Ainda há pouco histórico para medir sua frequência. Escolha um ponto de partida e ajuste quando quiser.';
  }
  const weeks = Math.round(pace.days / 7);
  return `Nas últimas ${weeks} semanas você fez ${plural(pace.workouts, 'treino', 'treinos')}, média de ${number(pace.perWeek, 1)} por semana contando as semanas paradas.`;
}

function Stepper({
  label,
  value,
  text,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const move = (delta: number) =>
    onChange(Math.min(max, Math.max(min, Math.round((value + delta) * 100) / 100)));
  return (
    <div className="tita-plan__stepper" role="group" aria-label={label}>
      <Button
        variant="secondary"
        aria-label={`Diminuir ${label}`}
        disabled={value <= min}
        onClick={() => move(-step)}
      >
        <MinusIcon size={18} />
      </Button>
      <output aria-live="polite">{text}</output>
      <Button
        variant="secondary"
        aria-label={`Aumentar ${label}`}
        disabled={value >= max}
        onClick={() => move(step)}
      >
        <PlusIcon size={18} />
      </Button>
    </div>
  );
}

export const PlanView: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requested = Number(params.get('year')) || undefined;
  const [service] = useState(() => new YearService());
  const [now] = useState(() => new Date());
  const [result, setResult] = useState<YearPlanResult | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await service.getPlan(requested);
      setResult(loaded);
      setDraft(loaded.progress ? null : draftFrom(loaded));
    } catch {
      setError('Não foi possível abrir o plano. Tente de novo.');
    }
  }, [service, requested]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!result) {
    return error ? (
      <StatusBanner type="error" message={error} />
    ) : (
      <p role="status">Lendo seu histórico…</p>
    );
  }

  const { year, progress, proposal } = result;
  const nextYear = defaultPlanYear(now);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await service.savePlan({
        year,
        targetWorkouts: draft.targetWorkouts,
        lifts: draft.lifts
          .filter(({ selected }) => selected)
          .map(({ selected: _selected, ...lift }) => lift),
      });
      await load();
      window.scrollTo(0, 0);
    } catch {
      setError('O plano não foi salvo. Tente de novo.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    try {
      await service.deletePlan(year);
      await load();
    } catch {
      setError('O plano não foi apagado. Tente de novo.');
    }
  };

  const setLift = (exerciseId: string, change: Partial<Draft['lifts'][number]>) =>
    setDraft(
      (current) =>
        current && {
          ...current,
          lifts: current.lifts.map((lift) =>
            lift.exerciseId === exerciseId ? { ...lift, ...change } : lift,
          ),
        },
    );

  return (
    <div className="tita-plan" data-testid="plan-view">
      <h2>Plano de {year}</h2>
      {error && <StatusBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {progress && !draft && (
        <>
          <section className="tita-plan__panel">
            <PlanProgressSummary progress={progress} />
          </section>
          <p className="tita-plan__hint">
            O ritmo compara seus treinos com a meta dividida por igual nos dias do ano. O plano fica
            neste aparelho e entra no seu backup.
          </p>
          <div className="tita-plan__actions">
            <Button onClick={() => navigate('/')}>Ir para o treino</Button>
            <Button variant="secondary" onClick={() => setDraft(draftFrom(result))}>
              Ajustar plano
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              Apagar plano
            </Button>
            {nextYear > year && (
              <Button variant="secondary" onClick={() => navigate(`/plan?year=${nextYear}`)}>
                Plano de {nextYear}
              </Button>
            )}
          </div>
        </>
      )}

      {draft && (
        <>
          <p className="tita-plan__basis">{paceSentence(proposal)}</p>

          <section className="tita-plan__panel" aria-labelledby="plan-workouts">
            <h3 id="plan-workouts">Treinos no ano</h3>
            <div className="tita-plan__options">
              {proposal.options.map(({ id, targetWorkouts }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={draft.targetWorkouts === targetWorkouts}
                  onClick={() => setDraft({ ...draft, targetWorkouts })}
                >
                  <strong>{number(targetWorkouts)}</strong>
                  <span>{(proposal.pace ? OPTION_LABELS : START_LABELS)[id]}</span>
                </button>
              ))}
            </div>
            <Stepper
              label="treinos no ano"
              value={draft.targetWorkouts}
              text={plural(draft.targetWorkouts, 'treino', 'treinos')}
              min={Math.max(1, proposal.done)}
              max={proposal.maxWorkouts}
              step={1}
              onChange={(targetWorkouts) => setDraft({ ...draft, targetWorkouts })}
            />
            <p>{splitSentence(draft.targetWorkouts, proposal, now)}</p>
          </section>

          {draft.lifts.length > 0 && (
            <section className="tita-plan__panel" aria-labelledby="plan-lifts">
              <h3 id="plan-lifts">Exercícios para acompanhar</h3>
              <p>Os que você mais fez nos últimos seis meses. Desmarque os que não quiser.</p>
              <ul className="tita-plan__lifts">
                {draft.lifts.map((lift) => {
                  const name = builtinExerciseName(lift.exerciseId, lift.exerciseName);
                  return (
                    <li key={lift.exerciseId}>
                      <label>
                        <input
                          type="checkbox"
                          checked={lift.selected}
                          onChange={(event) =>
                            setLift(lift.exerciseId, { selected: event.target.checked })
                          }
                        />
                        <span>
                          {name}
                          <small>
                            {lift.metric === 'LOAD' ? 'Maior carga' : 'Mais repetições'}:{' '}
                            {number(lift.start, 2)} {unit(lift.metric)}
                          </small>
                        </span>
                      </label>
                      {lift.selected && (
                        <Stepper
                          label={`meta de ${name}`}
                          value={lift.target}
                          text={`${number(lift.target, 2)} ${unit(lift.metric)}`}
                          min={Math.round((lift.start + lift.step) * 100) / 100}
                          max={lift.start * 2 + lift.step}
                          step={lift.step}
                          onChange={(target) => setLift(lift.exerciseId, { target })}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="tita-plan__hint">
                A sugestão é metade do que você subiu nos últimos 12 meses, com teto de 10% da carga
                (20% nas repetições), sempre em passos do incremento do exercício. Você pode mudar
                cada meta.
              </p>
            </section>
          )}

          <div className="tita-plan__actions">
            <Button size="lg" onClick={() => void save()} loading={saving} data-testid="save-plan">
              Salvar plano
            </Button>
            {progress && (
              <Button size="lg" variant="ghost" onClick={() => setDraft(null)}>
                Cancelar
              </Button>
            )}
          </div>
        </>
      )}

      <Dialog
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Apagar o plano de ${year}?`}
        description="Seus treinos continuam salvos. Só a meta é apagada."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              Apagar plano
            </Button>
          </>
        }
      />
    </div>
  );
};
