import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportBackup } from '../../src/backup/backup-exporter.js';
import { executeImport, preflightImport } from '../../src/backup/backup-importer.js';
import type { Routine } from '../../src/domain/entities/routine.js';
import type { WorkoutSnapshot } from '../../src/domain/entities/workout-snapshot.js';
import { motionOf } from '../../src/exercise-3d/media.js';
import type { IndexedDBTitaDatabase } from '../../src/repositories/indexeddb/tita-database.js';
import { ActiveWorkoutService } from '../../src/services/active-workout-service.js';
import { ExerciseLibraryService } from '../../src/services/exercise-library-service.js';
import { HistoryService } from '../../src/services/history-service.js';
import { startRoutineWorkout } from '../../src/services/start-routine-workout.js';
import { createTestDatabase } from '../helpers/test-db.js';

/**
 * Backup gerado pelo código publicado na versão 1.0.3, com todos os 218 exercícios daquela época em
 * quatro rotinas e quatro treinos terminados, mais um exercício criado pela pessoa.
 */
const json = gunzipSync(readFileSync('tests/fixtures/backup-1.0.3.json.gz')).toString('utf8');
const old = JSON.parse(json) as {
  records: { routines: Routine[]; workoutSnapshots: WorkoutSnapshot[] };
};
const CUSTOM = 'ex_meu-supino';

describe('dados de quem já usava o Titã', () => {
  let db: IndexedDBTitaDatabase;
  beforeEach(async () => {
    db = createTestDatabase('dados-antigos');
    await db.open();
  });
  afterEach(() => db.close());

  const restore = async () => {
    const preflight = await preflightImport(db, json);
    expect(preflight.errors ?? []).toEqual([]);
    expect(preflight.valid).toBe(true);
    expect((await executeImport(db, preflight.backup!, { mode: 'merge' })).success).toBe(true);
  };
  const upgradeInPlace = async () => {
    await db.transaction(['exercises', 'routines', 'workoutSnapshots'], 'readwrite', async (tx) => {
      for (const [name, rows] of Object.entries(old.records))
        if (name === 'exercises' || name === 'routines' || name === 'workoutSnapshots')
          for (const row of rows) await tx.getStore(name).put(row);
    });
  };

  it.each([
    ['backup restaurado', restore],
    ['banco que já estava no aparelho', upgradeInPlace],
  ])('%s: histórico e rotinas voltam iguais, e todo exercício abre', async (_, prepare) => {
    await prepare();
    const library = new ExerciseLibraryService(db);
    await library.initialize();
    const { records } = (await exportBackup(db)).backup;
    const byId = (rows: readonly unknown[]) =>
      ([...rows] as { id: string }[]).sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(records.workoutSnapshots!)).toEqual(byId(old.records.workoutSnapshots));
    expect(byId(records.routines!)).toEqual(byId(old.records.routines));

    const history = await new HistoryService(db).getHistory({ pageSize: 50 });
    expect(history.pagination.totalItems).toBe(4);

    const used = old.records.routines.flatMap(({ exercises }) => exercises);
    expect(used).toHaveLength(219);
    for (const { exerciseId } of used) {
      const exercise = await library.getExerciseById(exerciseId);
      expect(exercise, exerciseId).toBeTruthy();
      expect(exercise!.deletedAt).toBeUndefined();
      expect((await library.getExerciseHistory(exerciseId)).totalSessions).toBe(1);
    }
    expect((await library.getExerciseById(CUSTOM))!.name).toBe('Supino no aparelho da garagem');
    expect(used.filter(({ exerciseId }) => motionOf(exerciseId)).length).toBe(207);
  });

  it('a rotina antiga começa com as cargas de antes', async () => {
    await restore();
    const library = new ExerciseLibraryService(db);
    await library.initialize();
    const service = new ActiveWorkoutService(db);
    const routine = old.records.routines[0]!;
    const started = await startRoutineWorkout(routine, service, library);
    if (started.type !== 'started') throw new Error('já havia treino');
    expect(started.workout.exercises.map(({ exerciseId }) => exerciseId)).toEqual(
      routine.exercises.map(({ exerciseId }) => exerciseId),
    );
    expect(started.workout.exercises[1]!.sets[0]!.weight).toBe(21);
  });

  it('restaurar duas vezes não duplica nada', async () => {
    await restore();
    await restore();
    const { records } = (await exportBackup(db)).backup;
    expect(records.routines).toHaveLength(4);
    expect(records.workoutSnapshots).toHaveLength(4);
  });
});
