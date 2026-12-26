import type { EntityId } from '../common/types.js';
import type { WorkoutSnapshot } from '../entities/workout-snapshot.js';
import { isWorkingSet } from '../enums/set-type.js';
import { calculateSetVolume } from '../math/progress-math.js';
import { SEED_EXERCISES } from '../../data/seed-exercises.js';
import type { MuscleVolumeDistribution } from './types.js';

export type MuscleLookupFn = (exerciseId: EntityId, exerciseName?: string) => string | undefined;

const BUILTIN = new Map<string, string>();
for (const exercise of SEED_EXERCISES) {
  BUILTIN.set(exercise.id, exercise.primaryMuscle);
  BUILTIN.set(exercise.name.toLowerCase(), exercise.primaryMuscle);
}

/** Séries e volume por músculo principal, do mais treinado para o menos. */
export function computeMuscleDistribution(
  snapshots: readonly WorkoutSnapshot[],
  lookup?: MuscleLookupFn,
): MuscleVolumeDistribution[] {
  const muscles = new Map<string, { sets: number; volumeKg: number }>();
  let total = 0;
  for (const snapshot of snapshots) {
    for (const { exerciseId, exerciseName, sets } of snapshot.exercises) {
      const muscle =
        lookup?.(exerciseId, exerciseName) ??
        BUILTIN.get(exerciseId) ??
        BUILTIN.get(exerciseName?.toLowerCase() ?? '') ??
        'Geral';
      const entry = muscles.get(muscle) ?? { sets: 0, volumeKg: 0 };
      muscles.set(muscle, entry);
      for (const set of sets) {
        if (!set.completed || !isWorkingSet(set.type)) continue;
        entry.sets++;
        entry.volumeKg += calculateSetVolume(set);
        total++;
      }
    }
  }
  return [...muscles]
    .map(([muscle, { sets, volumeKg }]) => ({
      muscle,
      sets,
      volumeKg: Math.round(volumeKg * 10) / 10,
      percentage: total ? Math.round((sets / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg);
}
