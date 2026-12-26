import type { ActiveWorkout, ActiveWorkoutExercise } from '../entities/active-workout.js';
import type { RoutineGroup } from '../entities/routine.js';

export const groupOf = (
  workout: Pick<ActiveWorkout, 'groups'>,
  slotId: string,
): RoutineGroup | undefined =>
  workout.groups?.find((group) => group.exerciseSlotIds.includes(slotId));

export interface PlannedSet {
  readonly slot: ActiveWorkoutExercise;
  readonly set: ActiveWorkoutExercise['sets'][number];
}

/** Ordem de execução: no conjugado, série 1 de cada exercício, depois a série 2, e assim por diante. */
export function setsInOrder(slots: readonly ActiveWorkoutExercise[]): PlannedSet[] {
  const rounds = Math.max(0, ...slots.map((slot) => slot.sets.length));
  return Array.from({ length: rounds }, (_, round) =>
    slots.flatMap((slot) => (slot.sets[round] ? [{ slot, set: slot.sets[round] }] : [])),
  ).flat();
}

/** Exercícios do treino em blocos: o conjugado inteiro é um bloco só. */
export function workoutBlocks(
  workout: Pick<ActiveWorkout, 'exercises' | 'groups'>,
): { readonly group?: RoutineGroup; readonly slots: readonly ActiveWorkoutExercise[] }[] {
  const seen = new Set<string>();
  return workout.exercises.flatMap((exercise) => {
    if (seen.has(exercise.id)) return [];
    const group = groupOf(workout, exercise.id);
    const slots = group
      ? workout.exercises.filter((item) => group.exerciseSlotIds.includes(item.id))
      : [exercise];
    slots.forEach((slot) => seen.add(slot.id));
    return [group ? { group, slots } : { slots }];
  });
}

/** Descanso depois de uma série. No conjugado, só quando todos já fizeram aquela volta. */
export function restAfterSet(
  workout: Pick<ActiveWorkout, 'exercises' | 'groups'>,
  slotId: string,
  setIndex: number,
  ownRest: number,
): number {
  const group = groupOf(workout, slotId);
  if (!group) return ownRest;
  const others = workout.exercises.filter(
    (slot) => slot.id !== slotId && group.exerciseSlotIds.includes(slot.id),
  );
  if (others.some((slot) => slot.sets[setIndex] && !slot.sets[setIndex]!.completed)) return 0;
  return group.restAfterSeconds ?? ownRest;
}
