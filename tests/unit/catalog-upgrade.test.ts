import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../src/data/seed-exercises.js';
import { SEED_TEMPLATES } from '../../src/data/seed-templates.js';
import type { Exercise } from '../../src/domain/entities/exercise.js';
import { motionDetails } from '../../src/exercise-3d/details.js';
import { isTimedExercise, motionOf } from '../../src/exercise-3d/media.js';
import { IdbExerciseRepository } from '../../src/repositories/indexeddb/idb-exercise-repository.js';
import { ExerciseLibraryService } from '../../src/services/exercise-library-service.js';
import { createTestDatabase } from '../helpers/test-db.js';

const legacy = JSON.parse(
  readFileSync('tests/fixtures/legacy-exercises.json', 'utf8'),
) as Exercise[];

describe('Catálogo com os exercícios em 3D', () => {
  it('não repete id nem nome', () => {
    expect(new Set(SEED_EXERCISES.map(({ id }) => id)).size).toBe(SEED_EXERCISES.length);
    const names = SEED_EXERCISES.map(({ name }) => name.toLocaleLowerCase('pt-BR'));
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it('os 42 exercícios da primeira versão seguem com o mesmo id, músculo e instrução', () => {
    expect(legacy).toHaveLength(42);
    legacy.forEach((old, index) =>
      expect({ ...SEED_EXERCISES[index], name: old.name }).toEqual(old),
    );
  });

  it('todo modelo 3D tem miniatura dos dois corpos e músculos com nome', () => {
    const motions = SEED_EXERCISES.flatMap(({ id }) => motionOf(id) ?? []);
    expect(motions).toHaveLength(728);
    for (const motion of new Set(motions)) {
      for (const body of ['male', 'female'])
        expect(existsSync(`public/exercicios/${motion}-${body}.webp`), motion).toBe(true);
      const { muscles, mistakes } = motionDetails(motion);
      expect(muscles.length, motion).toBeGreaterThan(0);
      for (const { name } of muscles) expect(name, motion).toBeTruthy();
      for (const { label } of mistakes) expect(label, motion).toBeTruthy();
    }
  });

  it('prancha conta tempo, supino conta repetição', () => {
    const plank = SEED_EXERCISES.find(({ name }) => name.startsWith('Prancha'))!;
    expect(isTimedExercise(plank.id)).toBe(true);
    expect(isTimedExercise('00000000-0000-4000-8000-000000000001')).toBe(false);
  });

  it('as fichas prontas só usam exercícios que existem', () => {
    const ids = new Set(SEED_EXERCISES.map(({ id }) => id));
    for (const template of SEED_TEMPLATES)
      for (const routine of template.routines)
        for (const { defaultExerciseId } of routine.exercises)
          expect(ids.has(defaultExerciseId), defaultExerciseId).toBe(true);
  });

  it('a atualização só acrescenta: nada editado, apagado ou criado pela pessoa muda', async () => {
    const db = createTestDatabase('atualiza-catalogo');
    await db.open();
    try {
      const repo = new IdbExerciseRepository(db);
      const old = legacy.map((exercise, index) =>
        index === 0
          ? { ...exercise, name: 'Meu nome preservado', deletedAt: '2026-08-01T00:00:00.000Z' }
          : exercise,
      );
      const custom: Exercise = {
        ...legacy[0]!,
        id: 'custom-preserved',
        source: 'custom',
        name: 'Meu exercício',
      };
      await repo.saveMany([...old, custom]);
      const service = new ExerciseLibraryService(db);
      await service.initialize();
      await service.initialize();
      for (const exercise of [...old, custom])
        expect(await repo.getById(exercise.id)).toEqual(exercise);
      expect(await repo.getAll(true)).toHaveLength(SEED_EXERCISES.length + 1);
    } finally {
      db.close();
    }
  });
});
