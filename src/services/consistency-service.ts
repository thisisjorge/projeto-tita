import {
  buildConsistency,
  currentPlan,
  plannedDays,
  type Constancia,
  type PlannedDay,
} from '../domain/consistency.js';
import type { Routine } from '../domain/entities/routine.js';
import type { WorkoutSnapshot } from '../domain/entities/workout-snapshot.js';
import { IdbExerciseRepository } from '../repositories/indexeddb/idb-exercise-repository.js';
import { IdbProgramRepository } from '../repositories/indexeddb/idb-program-repository.js';
import { IdbRoutineRepository } from '../repositories/indexeddb/idb-routine-repository.js';
import { IdbWorkoutSnapshotRepository } from '../repositories/indexeddb/idb-workout-repository.js';
import type { TitaDatabase } from '../repositories/interfaces/database.interface.js';
import { getAppDatabase } from './db-provider.js';

export interface TrainingWeek {
  readonly constancia: Constancia;
  /** Rotinas que valem agora, na ordem da semana. */
  readonly plan: readonly Routine[];
  readonly planned: readonly PlannedDay[];
  readonly routines: readonly Routine[];
  readonly snapshots: readonly WorkoutSnapshot[];
  /** Nome dos exercícios criados pela pessoa. */
  readonly exerciseNames: Readonly<Record<string, string>>;
  readonly templateRefs: Readonly<Record<string, string>>;
}

export async function loadTrainingWeek(
  now = new Date(),
  db: TitaDatabase = getAppDatabase(),
): Promise<TrainingWeek> {
  if (!db.isOpen()) await db.open();
  const [routines, programs, snapshots, exercises] = await Promise.all([
    new IdbRoutineRepository(db).getAll(false),
    new IdbProgramRepository(db).getAll(),
    new IdbWorkoutSnapshotRepository(db).getAll(),
    new IdbExerciseRepository(db).getAll(true),
  ]);
  const plan = currentPlan(routines, programs);
  const planned = plannedDays(plan);
  return {
    constancia: buildConsistency(
      snapshots.map((snapshot) => ({
        date: new Date(snapshot.completedAt),
        title: snapshot.title,
      })),
      planned,
      now,
    ),
    plan,
    planned,
    routines,
    snapshots,
    exerciseNames: Object.fromEntries(exercises.map(({ id, name }) => [id, name])),
    templateRefs: Object.fromEntries(
      programs.map((program) => [program.id, program.templateRef ?? '']),
    ),
  };
}
