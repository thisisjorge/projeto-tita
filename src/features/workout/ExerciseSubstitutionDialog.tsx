import { useMemo, useState } from 'react';
import { builtinExerciseName } from '../../data/builtin-display.js';
import type { ActiveWorkout, ActiveWorkoutExercise } from '../../domain/entities/active-workout.js';
import type { Exercise } from '../../domain/entities/exercise.js';
import { rankSubstitutions, substitutionCatalogId } from '../../domain/workout/substitution.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { Dialog, StatusBanner } from '../../ui/components/index.js';
import { ExerciseSummary } from '../library/ExerciseBrowser.js';
import './substitution.css';

/** Um toque troca. As opções que a ficha aceita vêm antes das parecidas. */
export function ExerciseSubstitutionDialog({
  workout,
  slot,
  catalog,
  favorites,
  onClose,
  onConfirm,
}: {
  workout: ActiveWorkout;
  slot: ActiveWorkoutExercise;
  catalog: readonly Exercise[];
  favorites: readonly string[];
  onClose: () => void;
  onConfirm: (exerciseId: string) => Promise<void>;
}) {
  const current = catalog.find((e) => e.id === substitutionCatalogId(slot.exerciseId))!;
  const [equipment, setEquipment] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const inWorkout = workout.exercises.map((item) => substitutionCatalogId(item.exerciseId));
  const planned = (slot.alternativeIds ?? []).flatMap((id) =>
    inWorkout.includes(id) ? [] : (catalog.find((exercise) => exercise.id === id) ?? []),
  );
  const similar = useMemo(
    () =>
      rankSubstitutions(current, catalog, {
        reason: 'alternative',
        excludedIds: [
          ...workout.exercises.map((item) => item.exerciseId),
          ...(slot.alternativeIds ?? []),
        ],
        favoriteIds: favorites,
        availableEquipment: equipment ? [equipment] : undefined,
        limit: 12,
      }).flatMap(({ exerciseId }) => catalog.find((exercise) => exercise.id === exerciseId) ?? []),
    [current, catalog, workout.exercises, slot.alternativeIds, favorites, equipment],
  );

  const choose = async (id: string) => {
    setSaving(true);
    setFailed(false);
    try {
      await onConfirm(id);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  const list = (exercises: readonly Exercise[]) => (
    <div className="tita-substitution__list">
      {exercises.map((exercise) => (
        <button
          type="button"
          key={exercise.id}
          className="tita-substitution__candidate"
          disabled={saving}
          onClick={() => void choose(exercise.id)}
        >
          <ExerciseThumb exerciseId={exercise.id} />
          <ExerciseSummary exercise={exercise} />
        </button>
      ))}
    </div>
  );

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Trocar exercício"
      description={builtinExerciseName(slot.exerciseId, slot.exerciseName)}
      className="tita-substitution-sheet"
    >
      <div className="tita-substitution">
        {failed && (
          <StatusBanner type="error" message="A troca não foi salva. O treino continua igual." />
        )}
        {planned.length > 0 && (
          <section>
            <h3>A sua ficha também aceita</h3>
            {list(planned)}
          </section>
        )}
        <section>
          <h3>Parecidos</h3>
          <label className="tita-substitution__equipment">
            Equipamento
            <select value={equipment} onChange={(event) => setEquipment(event.target.value)}>
              <option value="">Qualquer um</option>
              {[...new Set(catalog.map((exercise) => exercise.equipment))].sort().map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          {similar.length ? list(similar) : <p>Nada parecido com esse equipamento.</p>}
        </section>
        <p className="tita-substitution__note">
          Só as séries que faltam mudam. A carga vem da última vez que você fez o outro exercício.
        </p>
      </div>
    </Dialog>
  );
}
