import { SEED_EXERCISES } from '../../src/data/seed-exercises.js';
import type { WorkoutSnapshot } from '../../src/domain/entities/workout-snapshot.js';
import { SetType } from '../../src/domain/enums/set-type.js';

export interface FixtureSet {
  kg?: number;
  reps?: number;
  type?: SetType;
  completed?: boolean;
}

/** One finished workout on a local calendar day, with totals computed like the app does. */
export function workoutOn(
  day: string,
  exercises: Record<string, readonly FixtureSet[]>,
  overrides: Partial<WorkoutSnapshot> = {},
): WorkoutSnapshot {
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(year!, month! - 1, date!, 19, 0);
  const list = Object.entries(exercises).map(([exerciseId, sets]) => {
    const saved = sets.map(({ kg, reps = 10, type = SetType.NORMAL, completed = true }, i) => ({
      id: `${day}-${exerciseId}-${i}`,
      setNumber: i + 1,
      type,
      completed,
      reps,
      ...(kg === undefined ? {} : { weight: kg }),
    }));
    const valid = saved.filter((set) => set.completed);
    return {
      exerciseId,
      exerciseName: SEED_EXERCISES.find(({ id }) => id === exerciseId)?.name ?? exerciseId,
      sets: saved,
      totalVolumeKg: valid
        .filter(({ type }) => type !== SetType.WARMUP)
        .reduce((sum, { weight = 0, reps }) => sum + weight * reps, 0),
      totalReps: valid.reduce((sum, { reps }) => sum + reps, 0),
    };
  });
  return {
    id: `snap-${day}`,
    schemaVersion: 1,
    sourceWorkoutId: `workout-${day}`,
    title: 'Treino',
    startedAt: new Date(at.getTime() - 3_600_000).toISOString(),
    completedAt: at.toISOString(),
    activeDurationMs: 3_600_000,
    totalDurationMs: 3_600_000,
    exercises: list,
    totalVolumeKg: list.reduce((sum, { totalVolumeKg }) => sum + totalVolumeKg, 0),
    totalReps: list.reduce((sum, { totalReps }) => sum + totalReps, 0),
    completedSetsCount: list.reduce((sum, { sets }) => sum + sets.length, 0),
    revision: 1,
    ...overrides,
  };
}

const seed = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** [exercise, load on January 1st, gain over the year, increment, reps] */
const DAYS: readonly (readonly (readonly [number, number, number, number, number])[])[] = [
  [
    [1, 60, 25, 2.5, 8],
    [2, 18, 8, 2, 10],
    [7, 45, 25, 5, 10],
    [14, 16, 6, 2, 10],
    [34, 20, 10, 2.5, 12],
  ],
  [
    [19, 70, 40, 5, 8],
    [20, 140, 80, 10, 10],
    [24, 60, 35, 2.5, 10],
    [28, 40, 25, 5, 15],
    [39, 0, 0, 1, 15],
  ],
  [
    [1, 60, 25, 2.5, 8],
    [8, 50, 20, 2.5, 8],
    [15, 7, 4, 1, 15],
    [30, 25, 7.5, 2.5, 10],
    [34, 20, 10, 2.5, 12],
  ],
];

/** A plausible year: about three workouts a week, a break in July, steady small gains. */
export function plausibleYear(year: number, until = new Date(year, 11, 26)): WorkoutSnapshot[] {
  const workouts: WorkoutSnapshot[] = [];
  const day = new Date(year, 0, 5);
  let index = 0;
  while (day <= until) {
    const week = Math.floor((day.getTime() - new Date(year, 0, 5).getTime()) / 604_800_000);
    const weekday = (day.getDay() + 6) % 7;
    const slot = [0, 2, 4].indexOf(weekday);
    const extra = weekday === 5 && week % 4 === 1;
    const away = (week >= 26 && week <= 27) || week === 7;
    const missed = slot === 2 && week % 5 === 3;
    if ((slot >= 0 || extra) && !away && !missed) {
      const progress = (day.getMonth() * 30 + day.getDate()) / 365;
      const plan = DAYS[extra ? 1 : slot]!;
      const iso = `${year}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      workouts.push(
        workoutOn(
          iso,
          Object.fromEntries(
            plan.map(([exercise, start, gain, step, reps]) => {
              const kg = start + Math.floor((gain * progress) / step) * step;
              return [seed(exercise), Array.from({ length: 4 }, () => ({ kg, reps }))];
            }),
          ),
          { activeDurationMs: (55 + (index % 5) * 6) * 60_000 },
        ),
      );
      index++;
    }
    day.setDate(day.getDate() + 1);
  }
  return workouts;
}
