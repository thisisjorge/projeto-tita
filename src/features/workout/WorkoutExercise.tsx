import React, { Suspense, lazy, useState } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { ActiveWorkoutExercise } from '../../domain/entities/active-workout.js';
import type { ExerciseSet } from '../../domain/entities/exercise-set.js';
import type { AdvancedTrackingSettings } from '../../domain/settings/advanced-tracking-settings.js';
import type {
  ProgressionSetSuggestion,
  ProgressionSuggestion,
} from '../../domain/progression/types.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { isTimedExercise, motionOf } from '../../exercise-3d/media.js';
import { workoutHelpContext } from '../../intelligence/help.js';
import { AnchoredMenu } from '../../ui/components/AnchoredMenu.js';
import { Button, LoadingFallback, SetRow } from '../../ui/components/index.js';
import { CrossIcon, PlusIcon } from '../../ui/components/icons.js';
import { formatDuration, formatSet } from '../../ui/set-format.js';
import { HelpAction } from '../intelligence/HelpAction.js';
import { ProgressionSuggestionCard } from './ProgressionSuggestionCard.js';

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

export function WorkoutExercise({
  slot,
  isCardio,
  previousSets,
  suggestion,
  settings,
  canSubstitute,
  canGroup,
  onUpdateSet,
  onAddSet,
  onRemoveSet,
  onSubstitute,
  onGroup,
  onRemove,
  onApplySuggestion,
  onIgnoreSuggestion,
}: {
  slot: ActiveWorkoutExercise;
  isCardio: boolean;
  previousSets?: readonly ExerciseSet[];
  suggestion?: ProgressionSuggestion;
  settings: AdvancedTrackingSettings;
  canSubstitute: boolean;
  canGroup: boolean;
  onUpdateSet: (setId: string, updates: Partial<ExerciseSet>) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onSubstitute: () => void;
  onGroup: () => void;
  onRemove: () => void;
  onApplySuggestion: (
    suggestion: ProgressionSuggestion,
    sets?: readonly ProgressionSetSuggestion[],
  ) => void;
  onIgnoreSuggestion: () => void;
}) {
  const [showModel, setShowModel] = useState(false);
  const name = builtinExerciseName(slot.exerciseId, slot.exerciseName);
  const timed = isTimedExercise(slot.exerciseId);
  const hasModel = motionOf(slot.exerciseId) !== null;
  const currentSet = slot.sets.find((set) => !set.completed)?.id;

  return (
    <section
      className="tita-workout-exercise"
      id={`exercicio-${slot.id}`}
      aria-label={name}
      data-done={!currentSet || undefined}
    >
      <header>
        <button
          type="button"
          className="tita-workout-exercise__thumb"
          disabled={!hasModel}
          aria-expanded={hasModel ? showModel : undefined}
          aria-label={hasModel ? `Ver ${name} em 3D` : `${name}, sem modelo 3D`}
          onClick={() => setShowModel(!showModel)}
        >
          <ExerciseThumb exerciseId={slot.exerciseId} eager />
        </button>
        <div className="tita-workout-exercise__title">
          <h2>{name}</h2>
          <p>Descanso de {formatDuration(slot.targetRestSeconds ?? 90)}</p>
        </div>
        <AnchoredMenu className="tita-exercise-options" label={`Opções de ${name}`}>
          {canSubstitute && <button onClick={onSubstitute}>Trocar exercício</button>}
          {canGroup && (
            <button onClick={onGroup} data-testid={`create-group-btn-${slot.id}`}>
              Fazer junto com outro
            </button>
          )}
          {slot.sets.every((set) => !set.completed) && (
            <button onClick={onRemove}>Tirar do treino</button>
          )}
          <HelpAction
            screen="workout"
            getContext={() => workoutHelpContext(slot, previousSets, suggestion)}
          />
        </AnchoredMenu>
      </header>

      {showModel && (
        <div className="tita-workout-exercise__model">
          <Suspense fallback={<LoadingFallback message="Abrindo..." />}>
            <Exercise3D exerciseId={slot.exerciseId} name={name} />
          </Suspense>
          <Button
            variant="ghost"
            onClick={() => setShowModel(false)}
            leftIcon={<CrossIcon size={18} />}
          >
            Fechar 3D
          </Button>
        </div>
      )}

      {suggestion && !timed && (
        <ProgressionSuggestionCard
          suggestion={suggestion}
          onApply={onApplySuggestion}
          onIgnore={onIgnoreSuggestion}
        />
      )}

      <div className="tita-workout-exercise__sets">
        {slot.sets.map((set) => {
          const previous =
            previousSets?.find((item) => item.setNumber === set.setNumber) ?? previousSets?.[0];
          const target = suggestion?.suggestedSets.find((item) => item.setNumber === set.setNumber);
          const update = (updates: Partial<ExerciseSet>) => onUpdateSet(set.id, updates);
          return (
            <SetRow
              key={set.id}
              setNumber={set.setNumber}
              type={set.type}
              weight={set.weight}
              reps={set.reps}
              rir={set.rir}
              rpe={set.rpe}
              tempo={set.tempo}
              notes={set.notes}
              durationSeconds={set.durationSeconds}
              distanceMeters={set.distanceMeters}
              completed={set.completed}
              current={set.id === currentSet}
              timed={timed ? (isCardio ? 'minutes' : 'seconds') : undefined}
              previousPerformance={previous && formatSet(slot.exerciseId, previous)}
              targetPerformance={
                target && !timed
                  ? formatSet(slot.exerciseId, { weight: target.weight, reps: target.reps })
                  : undefined
              }
              onRemove={slot.sets.length > 1 ? () => onRemoveSet(set.id) : undefined}
              showAdvanced={settings.enabled}
              showSetType={settings.showSetType}
              showRpe={settings.showRpe}
              showRir={settings.showRir}
              showTempo={settings.showTempo}
              showNotes={settings.showNotes}
              showDuration={settings.showDuration}
              showDistance={settings.showDistance}
              onInvalidCommit={() => update({ completed: false })}
              onWeightChange={(weight) => update({ weight })}
              onRepsChange={(reps) => update({ reps })}
              onTypeChange={(type) => update({ type })}
              onRpeChange={(rpe) => update({ rpe })}
              onRirChange={(rir) => update({ rir })}
              onTempoChange={(tempo) => update({ tempo })}
              onNotesChange={(notes) => update({ notes })}
              onDurationChange={(durationSeconds) => update({ durationSeconds })}
              onDistanceChange={(distanceMeters) => update({ distanceMeters })}
              onToggleComplete={() =>
                update(
                  set.completed
                    ? { completed: false }
                    : {
                        completed: true,
                        // Peso do corpo não precisa de carga digitada.
                        weight: set.weight ?? 0,
                        ...(timed
                          ? {
                              reps: set.reps ?? 0,
                              durationSeconds: set.durationSeconds ?? set.reps,
                            }
                          : {}),
                      },
                )
              }
            />
          );
        })}
      </div>
      <Button
        variant="ghost"
        className="tita-workout-exercise__add"
        onClick={onAddSet}
        leftIcon={<PlusIcon size={18} />}
        aria-label={`Adicionar série em ${name}`}
      >
        Mais uma série
      </Button>
    </section>
  );
}
