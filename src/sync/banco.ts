import {
  IndexedDBTitaDatabase,
  type TitaDatabaseOptions,
} from '../repositories/indexeddb/tita-database.js';
import type {
  DatabaseStoreName,
  DatabaseTransaction,
} from '../repositories/interfaces/database.interface.js';
import { bancoAtivo } from './aparelho.js';
import type { Colecao } from './tipos.js';

export const LOJAS: Record<Colecao, DatabaseStoreName> = {
  treinos: 'workoutSnapshots',
  rotinas: 'routines',
  programas: 'programs',
  exercicios: 'exercises',
  medidas: 'measurements',
  ajustes: 'metadata',
};
const LOJAS_SINCRONIZADAS = new Set<DatabaseStoreName>(Object.values(LOJAS));

const ouvintes = new Set<() => void>();

/** Avisa quando uma tela grava algo que sincroniza. */
export function aoGravar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
}

class BancoDoApp extends IndexedDBTitaDatabase {
  override async transaction<T>(
    lojas: readonly DatabaseStoreName[],
    modo: 'readonly' | 'readwrite',
    acao: (tx: DatabaseTransaction) => Promise<T>,
  ): Promise<T> {
    const resultado = await super.transaction(lojas, modo, acao);
    if (modo === 'readwrite' && lojas.some((loja) => LOJAS_SINCRONIZADAS.has(loja))) {
      ouvintes.forEach((ouvinte) => ouvinte());
    }
    return resultado;
  }
}

/** O banco de quem está usando o aparelho agora. É o que `db-provider.ts` deve abrir. */
export const criarBancoDoApp = (opcoes: TitaDatabaseOptions = {}): IndexedDBTitaDatabase =>
  new BancoDoApp({ dbName: bancoAtivo(), ...opcoes });
