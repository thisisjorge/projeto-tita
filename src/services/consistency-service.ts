import { dayOfIso, isoDay } from '../domain/consistency.js';
import type { Routine } from '../domain/entities/routine.js';
import type { WorkoutSnapshot } from '../domain/entities/workout-snapshot.js';
import { IdbExerciseRepository } from '../repositories/indexeddb/idb-exercise-repository.js';
import { IdbProgramRepository } from '../repositories/indexeddb/idb-program-repository.js';
import { IdbRoutineRepository } from '../repositories/indexeddb/idb-routine-repository.js';
import { IdbWorkoutSnapshotRepository } from '../repositories/indexeddb/idb-workout-repository.js';
import type { TitaDatabase } from '../repositories/interfaces/database.interface.js';
import { lerRegistro } from '../sync/aparelho.js';
import {
  calcularConstancia,
  calendarioLocal,
  diaPlanejado,
  rotinasValendo,
  type Constancia,
} from '../sync/constancia.js';
import { planoDoAparelho, registrarPlano } from '../sync/plano.js';
import { getAppDatabase } from './db-provider.js';

export interface TrainingWeek {
  readonly constancia: Constancia;
  /** Rotinas que valem agora, na ordem da semana. */
  readonly plan: readonly Routine[];
  readonly isPlanned: (day: number) => boolean;
  /** Dia do calendário em que um instante caiu, no fuso do plano. */
  readonly dayOf: (instant: string) => number;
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
  // Num aparelho recém-conectado a sincronização grava o plano, depois que as rotinas chegam.
  if (!lerRegistro().conta) await registrarPlano(db, now);
  const saved = await planoDoAparelho(db);
  const localDay = calendarioLocal(saved.fuso);
  const dayOf = (instant: string) => dayOfIso(localDay(new Date(instant)));
  // Mesma regra da conta: quem começou no meio da semana não deve os dias que já tinham passado.
  const firstDay = Math.min(
    dayOf(now.toISOString()),
    ...snapshots.map(({ startedAt }) => dayOf(startedAt)).filter(Number.isFinite),
  );
  return {
    constancia: calcularConstancia(
      snapshots.map(({ startedAt, title, activeDurationMs }) => ({
        inicio: startedAt,
        titulo: title,
        duracaoMs: activeDurationMs,
      })),
      saved,
      now,
      Infinity,
    ),
    plan: rotinasValendo(routines, programs),
    isPlanned: (day) => day >= firstDay && diaPlanejado(saved, isoDay(day)),
    dayOf,
    routines,
    snapshots,
    exerciseNames: Object.fromEntries(exercises.map(({ id, name }) => [id, name])),
    templateRefs: Object.fromEntries(
      programs.map((program) => [program.id, program.templateRef ?? '']),
    ),
  };
}
