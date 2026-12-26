import {
  FALLBACK_STORAGE_KEY,
  LegacyMigrationEngine,
  PRIMARY_STORAGE_KEY,
} from '../migration/legacy-migration-engine.js';
import { getAppDatabase } from './db-provider.js';

/** Há treinos da primeira versão do Titã guardados neste navegador? */
export function hasLegacyData(): boolean {
  try {
    return [PRIMARY_STORAGE_KEY, FALLBACK_STORAGE_KEY].some(
      (key) => (localStorage.getItem(key)?.length ?? 0) > 20,
    );
  } catch {
    return false;
  }
}

/** Traz os dados antigos sem apagar a origem. Devolve quantos treinos vieram. */
export async function migrateLegacyData(): Promise<number> {
  const db = getAppDatabase();
  if (!db.isOpen()) await db.open();
  const result = await new LegacyMigrationEngine(db).runMigration();
  if (!result.success) throw new Error(result.error ?? 'Os dados antigos não foram trazidos.');
  return result.counts.workoutSnapshots;
}
