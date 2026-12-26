import type { IndexedDBTitaDatabase } from '../repositories/indexeddb/tita-database.js';
import { criarBancoDoApp } from '../sync/banco.js';

let instance: IndexedDBTitaDatabase | null = null;

export function getAppDatabase(): IndexedDBTitaDatabase {
  if (!instance) {
    instance = criarBancoDoApp();
  }
  return instance;
}

export function setAppDatabaseForTesting(db: IndexedDBTitaDatabase | null): void {
  instance = db;
}
