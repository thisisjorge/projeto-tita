import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_LINK_CHARS,
  createProgramLink,
  isProgramLink,
  readProgramLink,
} from '../../src/backup/program-link.js';
import {
  findImportedProgram,
  importShareableProgram,
  validateShareableProgram,
} from '../../src/backup/program-sharing.js';
import type { Program } from '../../src/domain/entities/program.js';
import type { Routine } from '../../src/domain/entities/routine.js';
import {
  restAfterSet,
  setsInOrder,
  workoutBlocks,
} from '../../src/domain/workout/exercise-group.js';
import type { IndexedDBTitaDatabase } from '../../src/repositories/indexeddb/tita-database.js';
import { ActiveWorkoutService } from '../../src/services/active-workout-service.js';
import { ExerciseLibraryService } from '../../src/services/exercise-library-service.js';
import { startRoutineWorkout } from '../../src/services/start-routine-workout.js';
import { createTestDatabase } from '../helpers/test-db.js';

const json = readFileSync('tests/fixtures/treino-exemplo.titan-program.json', 'utf8');
const shareable = validateShareableProgram(json).shareable!;
const link = (text: string) => `#treino=1.${deflateRawSync(text).toString('base64url')}`;

describe('treino que chega por link', () => {
  let db: IndexedDBTitaDatabase;
  beforeEach(async () => {
    db = createTestDatabase('treino-por-link');
    await db.open();
  });
  afterEach(() => db.close());

  const all = async () =>
    db.transaction(['programs', 'routines'], 'readonly', async (tx) => ({
      programs: await tx.getStore<Program>('programs').getAll(),
      routines: await tx.getStore<Routine>('routines').getAll(),
    }));

  it('vai e volta inteiro, só na parte do endereço que não chega ao servidor', async () => {
    const url = new URL(await createProgramLink('https://exemplo.com/', json));
    expect(url.pathname).toBe('/app');
    expect(url.search).toBe('');
    expect(isProgramLink(url.hash)).toBe(true);
    expect(JSON.parse(await readProgramLink(url.hash))).toEqual(JSON.parse(json));
  });

  it('recusa link cortado, de outra versão, grande demais ou que explode ao abrir', async () => {
    await expect(readProgramLink(link(json).slice(0, -20))).rejects.toThrow('incompleto');
    await expect(readProgramLink('#treino=2.abc')).rejects.toThrow('outra versão');
    await expect(readProgramLink('#treino=1.<script>')).rejects.toThrow('incompleto');
    await expect(readProgramLink(`#treino=1.${'a'.repeat(MAX_LINK_CHARS + 1)}`)).rejects.toThrow(
      'grande demais',
    );
    await expect(readProgramLink(link(' '.repeat(5_000_000)))).rejects.toThrow('grande demais');
  });

  it('conteúdo estranho não passa: tipo errado, número absurdo e chave desconhecida', () => {
    expect(validateShareableProgram('{"format":"outro"}').shareable).toBeFalsy();
    expect(validateShareableProgram('[]').shareable).toBeFalsy();
    const hostile = JSON.parse(json);
    hostile.routines[0].name = { toString: 'x' };
    expect(validateShareableProgram(JSON.stringify(hostile)).shareable).toBeFalsy();
    const extra = JSON.parse(json);
    extra.routines[0].programId = 'de-outra-pessoa';
    extra.routines[0].exercises[0].sets[0].completed = true;
    const clean = validateShareableProgram(JSON.stringify(extra)).shareable!;
    expect(JSON.stringify(clean)).not.toMatch(/de-outra-pessoa|completed/);
  });

  it('reconhece o treino repetido e dá os mesmos ids em outro aparelho', async () => {
    expect(await findImportedProgram(db, shareable)).toBeNull();
    const first = await importShareableProgram(db, shareable, { activate: true });
    expect((await findImportedProgram(db, shareable))?.id).toBe(first.programId);

    const other = createTestDatabase('outro-aparelho');
    await other.open();
    const second = await importShareableProgram(other, shareable, { activate: true });
    other.close();
    expect(second).toEqual(first);
  });

  it('outra cópia só entra quando pedida, e só um programa vale por vez', async () => {
    const first = await importShareableProgram(db, shareable, { activate: true });
    const copy = await importShareableProgram(db, shareable, { activate: true });
    expect(copy.programId).not.toBe(first.programId);
    const { programs, routines } = await all();
    expect(routines).toHaveLength(8);
    expect(new Set(routines.map(({ id }) => id)).size).toBe(8);
    expect(programs.filter(({ active }) => active).map(({ id }) => id)).toEqual([copy.programId]);
  });

  it('conjugado alterna A e B sem descanso no meio, e cada queda guarda carga e repetição', async () => {
    await importShareableProgram(db, shareable, { activate: true });
    const library = new ExerciseLibraryService(db);
    await library.initialize();
    const service = new ActiveWorkoutService(db);
    const monday = (await all()).routines.find(({ weekday }) => weekday === 'SEGUNDA')!;
    const started = await startRoutineWorkout(monday, service, library);
    if (started.type !== 'started') throw new Error('já havia treino');
    let { workout } = started;

    const [, pair] = workoutBlocks(workout);
    expect(pair!.slots).toHaveLength(2);
    const order = setsInOrder(pair!.slots);
    expect(order.map(({ slot, set }) => `${pair!.slots.indexOf(slot)}${set.setNumber}`)).toEqual([
      '01',
      '11',
      '02',
      '12',
      '03',
      '13',
    ]);
    const [a, b] = order;
    workout = await service.updateSet(workout.id, a!.slot.id, a!.set.id, { completed: true });
    expect(await service.getActiveTimer()).toBeNull();
    expect(restAfterSet(workout, a!.slot.id, 0, 90)).toBe(0);
    workout = await service.updateSet(workout.id, b!.slot.id, b!.set.id, { completed: true });
    expect((await service.getActiveTimer())?.durationSeconds).toBe(75);

    const raise = workout.exercises[3]!;
    workout = await service.updateSet(workout.id, raise.id, raise.sets[0]!.id, {
      weight: 9,
      drops: [
        { weight: 7, reps: 10 },
        { weight: 5, reps: 12 },
      ],
      completed: true,
    });
    // As cargas das quedas seguem para a próxima série, sem marcar nada como feito.
    expect(workout.exercises[3]!.sets[1]).toMatchObject({
      completed: false,
      drops: [{ weight: 7 }, { weight: 5 }],
    });

    const snapshot = await service.finalizeWorkout(workout.id);
    expect(JSON.stringify(snapshot)).toContain('"weight":7');
    const again = await startRoutineWorkout(monday, service, library);
    if (again.type !== 'started') throw new Error('já havia treino');
    expect(again.workout.exercises[3]!.sets[0]!.drops).toMatchObject([
      { weight: 7 },
      { weight: 5 },
    ]);
  });
});
