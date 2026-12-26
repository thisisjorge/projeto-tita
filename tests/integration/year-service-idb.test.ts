import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportBackup } from '../../src/backup/backup-exporter.js';
import { executeImport, preflightImport } from '../../src/backup/backup-importer.js';
import { IdbMetadataRepository } from '../../src/repositories/indexeddb/idb-metadata-repository.js';
import { IdbWorkoutSnapshotRepository } from '../../src/repositories/indexeddb/idb-workout-repository.js';
import type { IndexedDBTitaDatabase } from '../../src/repositories/indexeddb/tita-database.js';
import { YearService, yearPlanKey } from '../../src/services/year-service.js';
import { createTestDatabase } from '../helpers/test-db.js';
import { plausibleYear } from '../helpers/year-fixture.js';

const NOW = new Date(2026, 11, 26, 12);

describe('Ano e plano no IndexedDB', () => {
  let db: IndexedDBTitaDatabase;
  let service: YearService;

  beforeEach(async () => {
    db = createTestDatabase('ano');
    await db.open();
    service = new YearService(db);
  });
  afterEach(() => db.close());

  const seed = () => new IdbWorkoutSnapshotRepository(db).saveMany(plausibleYear(2026));

  it('banco sem treino e sem plano não mostra nada na tela inicial', async () => {
    expect(await service.getHomeState(NOW)).toEqual({
      review: null,
      progress: null,
      offerPlanYear: null,
    });
  });

  it('oferece o ano e o plano na virada, e só o plano depois', async () => {
    await seed();
    const december = await service.getHomeState(NOW);
    expect(december.review?.year).toBe(2026);
    expect(december.offerPlanYear).toBe(2027);
    const january = await service.getHomeState(new Date(2027, 0, 5));
    expect(january.review?.year).toBe(2026);
    expect(january.offerPlanYear).toBe(2027);

    const { proposal } = await service.getPlan(2027, NOW);
    await service.savePlan({ year: 2027, targetWorkouts: 160, lifts: proposal.lifts }, NOW);
    const march = await service.getHomeState(new Date(2027, 2, 5));
    expect(march).toMatchObject({ review: null, offerPlanYear: null });
    expect(march.progress).toMatchObject({ status: 'RUNNING', plan: { targetWorkouts: 160 } });
  });

  it('ajustar o plano mantém a data de criação, e apagar não toca nos treinos', async () => {
    await seed();
    await service.savePlan({ year: 2027, targetWorkouts: 150, lifts: [] }, NOW);
    const later = new Date(2027, 3, 1);
    const edited = await service.savePlan({ year: 2027, targetWorkouts: 140, lifts: [] }, later);
    expect(edited.createdAt).toBe(NOW.toISOString());
    expect(edited.updatedAt).toBe(later.toISOString());
    await service.deletePlan(2027);
    expect((await service.getPlan(2027, NOW)).progress).toBeNull();
    expect((await service.getReview(2026, NOW)).review.workouts).toBeGreaterThan(100);
  });

  it('o plano vai no backup e volta em outro aparelho', async () => {
    await seed();
    const { proposal } = await service.getPlan(2027, NOW);
    const saved = await service.savePlan(
      { year: 2027, targetWorkouts: 160, lifts: proposal.lifts },
      NOW,
    );
    const { json } = await exportBackup(db);

    const other = createTestDatabase('outro');
    await other.open();
    const preflight = await preflightImport(other, json);
    expect(preflight.errors).toEqual([]);
    const result = await executeImport(other, preflight.backup!, { mode: 'merge' });
    expect(result.success).toBe(true);
    const restored = await new YearService(other).getPlan(2027, NOW);
    expect(restored.progress!.plan).toEqual(saved);
    other.close();
  });

  it('backup antigo, sem plano, continua entrando sem apagar o plano atual', async () => {
    const { json } = await exportBackup(db);
    await service.savePlan({ year: 2027, targetWorkouts: 100, lifts: [] }, NOW);
    const preflight = await preflightImport(db, json);
    await executeImport(db, preflight.backup!, { mode: 'merge' });
    expect((await service.getPlan(2027, NOW)).progress?.plan.targetWorkouts).toBe(100);
  });

  it('registro estragado vira "sem plano" em vez de erro', async () => {
    await new IdbMetadataRepository(db).set(yearPlanKey(2027), { year: '2027' });
    expect((await service.getPlan(2027, NOW)).progress).toBeNull();
    expect((await service.getHomeState(NOW)).progress).toBeNull();
  });
});
