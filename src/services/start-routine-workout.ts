import type { Routine } from '../domain/entities/routine.js';
import { freshTechnique } from '../domain/entities/set-technique.js';
import { SetType } from '../domain/enums/set-type.js';
import { generateId } from '../domain/common/id.js';
import { isTimedExercise } from '../exercise-3d/media.js';
import type { ActiveWorkoutService } from './active-workout-service.js';
import type { ExerciseLibraryService } from './exercise-library-service.js';

export async function startRoutineWorkout(
  routine: Routine,
  workoutService: ActiveWorkoutService,
  libraryService: ExerciseLibraryService,
) {
  const slotIds = new Map(routine.exercises.map((slot) => [slot.id, generateId('slot')]));
  const groups = (routine.groups ?? [])
    .map((group) => ({
      ...group,
      id: generateId('group'),
      exerciseSlotIds: group.exerciseSlotIds.flatMap((id) => slotIds.get(id) ?? []),
    }))
    .filter((group) => group.exerciseSlotIds.length > 1);
  const exercises = await Promise.all(
    routine.exercises.map(async (slot, index) => {
      const occurrence = routine.exercises
        .slice(0, index)
        .filter((other) => other.exerciseId === slot.exerciseId).length;
      const [previous, exercise] = await Promise.all([
        workoutService.getPreviousExerciseSets(slot.exerciseId, {
          routineId: routine.id,
          occurrence,
        }),
        libraryService.getExerciseById(slot.exerciseId),
      ]);
      const id = slotIds.get(slot.id)!;
      const groupId = groups.find((group) => group.exerciseSlotIds.includes(id))?.id;
      // Prancha, alongamento e cardio: o alvo da ficha é tempo, em segundos.
      const timed = isTimedExercise(slot.exerciseId);
      return {
        id,
        exerciseId: slot.exerciseId,
        exerciseName: exercise?.name ?? `Exercício ${index + 1}`,
        order: index + 1,
        targetRestSeconds: slot.restSeconds ?? 90,
        notes: slot.notes,
        alternativeIds: slot.alternativeIds,
        progressionStrategy: slot.progressionStrategy ?? routine.defaultProgressionStrategy,
        sets: slot.sets.map((set, setIndex) => {
          const previousSet = previous?.[setIndex] ?? previous?.[0];
          const last = timed ? (previousSet?.durationSeconds ?? previousSet?.reps) : undefined;
          // Até a falha não tem número combinado: fica em branco até a pessoa terminar.
          const open = set.type === SetType.FAILURE || set.type === SetType.AMRAP;
          const target =
            set.targetReps ?? (open ? undefined : (last ?? previousSet?.reps ?? set.minReps));
          return {
            id: generateId('set'),
            setNumber: setIndex + 1,
            type: set.type,
            weight: set.targetLoad ?? previousSet?.weight,
            reps: timed
              ? undefined
              : set.cluster
                ? set.cluster.blocks * set.cluster.reps
                : (target ?? (open ? undefined : 10)),
            durationSeconds: timed ? (set.targetDurationSeconds ?? target) : undefined,
            minReps: set.minReps,
            maxReps: set.maxReps,
            targetRir: set.targetRir,
            restTargetSeconds: set.restSeconds ?? slot.restSeconds ?? 90,
            notes: set.notes,
            groupId,
            ...freshTechnique(set, previousSet),
            completed: false,
          };
        }),
      };
    }),
  );
  return workoutService.startWorkout({
    title: routine.name,
    sourceRoutineId: routine.id,
    exercises,
    groups,
  });
}
