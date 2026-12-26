import React, { Suspense, lazy, useState } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { ActiveWorkoutExercise } from '../../domain/entities/active-workout.js';
import type { ExerciseSet } from '../../domain/entities/exercise-set.js';
import type { RoutineGroup } from '../../domain/entities/routine.js';
import { dropLoad } from '../../domain/entities/set-technique.js';
import { GroupType } from '../../domain/enums/group-type.js';
import { SetType } from '../../domain/enums/set-type.js';
import type {
  ProgressionSetSuggestion,
  ProgressionSuggestion,
} from '../../domain/progression/types.js';
import type { AdvancedTrackingSettings } from '../../domain/settings/advanced-tracking-settings.js';
import { setsInOrder } from '../../domain/workout/exercise-group.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise, motionOf } from '../../exercise-3d/media.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { Button, LoadingFallback, SetRow } from '../../ui/components/index.js';
import { CheckIcon, CrossIcon, PlusIcon, SwapIcon } from '../../ui/components/icons.js';
import { formatDuration, formatGoal, formatPlan, formatSet } from '../../ui/set-format.js';
import { ProgressionSuggestionCard } from './ProgressionSuggestionCard.js';

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

export const GROUP_LABELS: Record<GroupType, string> = {
  [GroupType.SUPERSET]: 'Conjugado',
  [GroupType.TRI_SET]: 'Tri-set',
  [GroupType.GIANT_SET]: 'Série gigante',
  [GroupType.CIRCUIT]: 'Circuito',
};

/** Mudança calculada em cima do que já está salvo, para dois toques rápidos não se atropelarem. */
export type SetChange = Partial<ExerciseSet> | ((set: ExerciseSet) => Partial<ExerciseSet>);

export interface WorkoutBlockProps {
  slots: readonly ActiveWorkoutExercise[];
  group?: RoutineGroup;
  open: boolean;
  currentSetId?: string;
  isCardio: (exerciseId: string) => boolean;
  previous: Readonly<Record<string, readonly ExerciseSet[]>>;
  suggestions: Readonly<Record<string, ProgressionSuggestion>>;
  settings: AdvancedTrackingSettings;
  canSubstitute: (slot: ActiveWorkoutExercise) => boolean;
  canGroup: boolean;
  onToggle: () => void;
  onUpdateSet: (slotId: string, setId: string, change: SetChange) => void;
  onBlockDone: (slotId: string, set: ExerciseSet) => void;
  onAddSet: (slotIds: readonly string[]) => void;
  onRemoveSet: (slotId: string, setId: string) => void;
  onSubstitute: (slotId: string) => void;
  onGroup: (slotId: string) => void;
  onUngroup: (groupId: string) => void;
  onRemove: (slotId: string) => void;
  onApplySuggestion: (
    slotId: string,
    suggestion: ProgressionSuggestion,
    sets?: readonly ProgressionSetSuggestion[],
  ) => void;
  onIgnoreSuggestion: (slotId: string) => void;
}

const nameOf = (slot: ActiveWorkoutExercise) =>
  builtinExerciseName(slot.exerciseId, slot.exerciseName);

const sentence = (parts: readonly (string | false | undefined)[]) => {
  const text = parts.filter(Boolean).join('. ');
  return text ? text[0]!.toLocaleUpperCase('pt-BR') + text.slice(1) : undefined;
};

/** Um exercício, ou os exercícios de um conjugado, com as séries na ordem em que são feitas. */
export function WorkoutBlock(props: WorkoutBlockProps) {
  const { slots, group, open, currentSetId, previous, suggestions } = props;
  const [modelOf, setModelOf] = useState<string | null>(null);
  const sets = slots.flatMap((slot) => slot.sets);
  const done = sets.filter((set) => set.completed).length;
  const finished = done === sets.length;
  const names = slots.map(nameOf);
  const letters = slots.map((_, index) => String.fromCharCode(65 + index));

  if (!open) {
    return (
      <section
        id={`exercicio-${slots[0]!.id}`}
        className="tita-block"
        data-done={finished || undefined}
      >
        <button
          type="button"
          className="tita-block__closed"
          aria-expanded={false}
          aria-label={`Abrir ${names.join(' e ')}, ${done} de ${sets.length} séries feitas`}
          onClick={props.onToggle}
        >
          <span className="tita-block__thumbs" data-pair={slots.length > 1 || undefined}>
            {slots.slice(0, 2).map((slot) => (
              <ExerciseThumb key={slot.id} exerciseId={slot.exerciseId} />
            ))}
          </span>
          <span>
            <strong>{[...new Set(names)].join(' + ')}</strong>
            <span>
              {group
                ? `${Math.max(...slots.map((slot) => slot.sets.length))} voltas`
                : formatPlan(slots[0]!.sets, isTimedExercise(slots[0]!.exerciseId))}
            </span>
          </span>
          <span className="tita-block__count">
            {finished ? <CheckIcon size={24} strokeWidth={2.6} /> : `${done}/${sets.length}`}
          </span>
        </button>
      </section>
    );
  }

  const removable = (slot: ActiveWorkoutExercise) => slot.sets.every((set) => !set.completed);
  const rest = group?.restAfterSeconds ?? slots[0]!.targetRestSeconds ?? 90;

  return (
    <section
      id={`exercicio-${slots[0]!.id}`}
      className="tita-block"
      aria-label={names.join(' e ')}
      data-open
      data-testid={group ? `exercise-group-container-${group.id}` : undefined}
    >
      {group && (
        <div className="tita-block__group">
          <strong data-testid={`group-badge-${group.id}`}>{GROUP_LABELS[group.type]}</strong>
          <span>
            Sem parar entre {letters.join(' e ')}. Descanso de {formatDuration(rest)} depois da
            volta.
          </span>
        </div>
      )}
      {slots.map((slot, index) => {
        const hasModel = motionOf(slot.exerciseId) !== null;
        const name = names[index]!;
        const timed = isTimedExercise(slot.exerciseId);
        return (
          <React.Fragment key={slot.id}>
            <header className="tita-workout-exercise">
              <button
                type="button"
                className="tita-workout-exercise__thumb"
                disabled={!hasModel}
                aria-expanded={hasModel ? modelOf === slot.id : undefined}
                aria-label={hasModel ? `Ver ${name} em 3D` : `${name}, sem modelo 3D`}
                onClick={() => setModelOf(modelOf === slot.id ? null : slot.id)}
              >
                <ExerciseThumb exerciseId={slot.exerciseId} eager />
              </button>
              <div className="tita-workout-exercise__title">
                <h2>
                  {group && <span aria-hidden="true">{letters[index]}</span>}
                  {name}
                </h2>
                <p>
                  {formatPlan(slot.sets, timed)}
                  {!group && (rest ? `, descanso de ${formatDuration(rest)}` : ', sem descanso')}
                </p>
                {slot.notes && <p className="tita-workout-exercise__notes">{slot.notes}</p>}
              </div>
              <div className="tita-workout-exercise__tools">
                {props.canSubstitute(slot) && (
                  <button
                    type="button"
                    className="tita-icon-button"
                    aria-label={`Trocar ${name}`}
                    title="Trocar exercício"
                    onClick={() => props.onSubstitute(slot.id)}
                  >
                    <SwapIcon size={22} />
                  </button>
                )}
                <AnchoredMenu className="tita-exercise-options" label={`Opções de ${name}`}>
                  <button onClick={props.onToggle}>Recolher</button>
                  {group ? (
                    <button
                      onClick={() => props.onUngroup(group.id)}
                      data-testid={`ungroup-btn-${group.id}`}
                    >
                      Fazer separado
                    </button>
                  ) : (
                    props.canGroup && (
                      <button
                        onClick={() => props.onGroup(slot.id)}
                        data-testid={`create-group-btn-${slot.id}`}
                      >
                        Conjugar com outro
                      </button>
                    )
                  )}
                  {removable(slot) && (
                    <button onClick={() => props.onRemove(slot.id)}>Tirar do treino</button>
                  )}
                </AnchoredMenu>
              </div>
            </header>
            {modelOf === slot.id && (
              <div className="tita-workout-exercise__model">
                <Suspense fallback={<LoadingFallback message="Abrindo..." />}>
                  <Exercise3D exerciseId={slot.exerciseId} name={name} />
                </Suspense>
                <Button
                  variant="ghost"
                  onClick={() => setModelOf(null)}
                  leftIcon={<CrossIcon size={18} />}
                >
                  Fechar 3D
                </Button>
              </div>
            )}
            {suggestions[slot.id] && (
              <ProgressionSuggestionCard
                suggestion={suggestions[slot.id]!}
                onApply={(suggestion, chosen) =>
                  props.onApplySuggestion(slot.id, suggestion, chosen)
                }
                onIgnore={() => props.onIgnoreSuggestion(slot.id)}
              />
            )}
          </React.Fragment>
        );
      })}

      <div className="tita-block__sets">
        {setsInOrder(slots).map(({ slot, set }) => (
          <WorkoutSet
            key={set.id}
            slot={slot}
            set={set}
            letter={group && letters[slots.indexOf(slot)]}
            current={set.id === currentSetId}
            props={props}
            previousSets={previous[slot.id]}
            suggestion={suggestions[slot.id]}
          />
        ))}
      </div>
      <Button
        variant="ghost"
        className="tita-block__add"
        onClick={() => props.onAddSet(slots.map((slot) => slot.id))}
        leftIcon={<PlusIcon size={18} />}
        aria-label={`Adicionar série em ${names.join(' e ')}`}
      >
        {group ? 'Mais uma volta' : 'Série extra'}
      </Button>
    </section>
  );
}

function WorkoutSet({
  slot,
  set,
  letter,
  current,
  props,
  previousSets,
  suggestion,
}: {
  slot: ActiveWorkoutExercise;
  set: ExerciseSet;
  letter?: string;
  current: boolean;
  props: WorkoutBlockProps;
  previousSets?: readonly ExerciseSet[];
  suggestion?: ProgressionSuggestion;
}) {
  const { settings } = props;
  const timed = isTimedExercise(slot.exerciseId);
  const last = previousSets?.find((item) => item.setNumber === set.setNumber) ?? previousSets?.[0];
  const target = suggestion?.suggestedSets.find((item) => item.setNumber === set.setNumber);
  const update = (change: SetChange) => props.onUpdateSet(slot.id, set.id, change);
  const special =
    set.type !== SetType.NORMAL || set.drops?.length || set.cluster || (set.minReps && set.maxReps);
  return (
    <SetRow
      setNumber={set.setNumber}
      title={letter}
      type={set.type}
      weight={set.weight}
      reps={set.reps}
      rir={set.rir}
      rpe={set.rpe}
      tempo={set.tempo}
      notes={set.notes}
      durationSeconds={set.durationSeconds}
      distanceMeters={set.distanceMeters}
      drops={set.drops}
      cluster={set.cluster}
      goal={sentence([
        set.type === SetType.WARMUP && 'Aquecimento',
        special ? formatGoal({ ...set, reps: undefined }, timed) : undefined,
        set.holdSeconds !== undefined && `Segure ${set.holdSeconds} s na contração`,
        set.cue,
      ])}
      completed={set.completed}
      current={current}
      timed={timed ? (props.isCardio(slot.exerciseId) ? 'minutes' : 'seconds') : undefined}
      previousReps={last?.reps}
      previousPerformance={last && formatSet(slot.exerciseId, last)}
      targetPerformance={
        target && formatSet(slot.exerciseId, { weight: target.weight, reps: target.reps })
      }
      onRemove={slot.sets.length > 1 ? () => props.onRemoveSet(slot.id, set.id) : undefined}
      showAdvanced={settings.enabled}
      showSetType={settings.enabled && settings.showSetType}
      showRpe={settings.showRpe}
      showRir={settings.showRir}
      showTempo={settings.showTempo}
      showNotes={settings.showNotes}
      showDuration={settings.showDuration}
      showDistance={settings.showDistance}
      onInvalidCommit={() => update({ completed: false })}
      onWeightChange={(weight) =>
        update((saved) => ({
          weight,
          // "Metade da carga" acompanha a carga da série.
          ...(weight && saved.drops?.some((drop) => drop.loadFactor)
            ? {
                drops: saved.drops.map((drop) =>
                  drop.loadFactor ? { ...drop, weight: dropLoad(weight, drop.loadFactor) } : drop,
                ),
              }
            : {}),
        }))
      }
      onRepsChange={(reps) => update({ reps })}
      onTypeChange={(type) => update({ type })}
      onRpeChange={(rpe) => update({ rpe })}
      onRirChange={(rir) => update({ rir })}
      onTempoChange={(tempo) => update({ tempo })}
      onNotesChange={(notes) => update({ notes })}
      onDurationChange={(durationSeconds) => update({ durationSeconds })}
      onDistanceChange={(distanceMeters) => update({ distanceMeters })}
      onDropsChange={(change) => update((saved) => ({ drops: change(saved.drops ?? []) }))}
      onBlockDone={() => props.onBlockDone(slot.id, set)}
      onToggleComplete={() =>
        update((saved) =>
          set.completed
            ? {
                completed: false,
                ...(saved.cluster ? { cluster: { ...saved.cluster, done: 0 } } : {}),
              }
            : {
                completed: true,
                // Peso do corpo não precisa de carga digitada.
                weight: saved.weight ?? 0,
                ...(saved.drops?.length
                  ? {
                      drops: saved.drops.map((drop) => ({
                        ...drop,
                        weight:
                          drop.weight ??
                          (drop.loadFactor && saved.weight
                            ? dropLoad(saved.weight, drop.loadFactor)
                            : undefined),
                      })),
                    }
                  : {}),
                ...(timed
                  ? {
                      reps: saved.reps ?? 0,
                      durationSeconds: saved.durationSeconds ?? saved.reps,
                    }
                  : {}),
              },
        )
      }
    />
  );
}
