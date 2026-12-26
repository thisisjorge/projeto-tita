/** Lê e guarda o plano de dias num banco do app. Usado pelas telas e pela sincronização. */
import type {
  MetadataRecord,
  TitaDatabase,
} from '../repositories/interfaces/database.interface.js';
import {
  CHAVE_PLANO,
  calendarioLocal,
  comDias,
  diasDasRotinas,
  inicioDasRotinas,
  lerPlano,
  planoDaPessoa,
  rotinasValendo,
  type DiaDaSemana,
  type PlanoDeDias,
  type ProgramaDeTreino,
  type RotinaComDia,
} from './constancia.js';

export const fusoDoAparelho = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const ler = (db: TitaDatabase) =>
  db.transaction(['routines', 'programs', 'metadata'], 'readonly', async (tx) => ({
    rotinas: rotinasValendo(
      await tx.getStore<RotinaComDia>('routines').getAll(),
      await tx.getStore<ProgramaDeTreino>('programs').getAll(),
    ),
    salvo: lerPlano((await tx.getStore<MetadataRecord>('metadata').get(CHAVE_PLANO))?.value),
  }));

export async function planoDoAparelho(db: TitaDatabase): Promise<PlanoDeDias> {
  const { rotinas, salvo } = await ler(db);
  return planoDaPessoa(salvo, rotinas, fusoDoAparelho());
}

/** Anota a mudança de dias das rotinas, para as semanas passadas não mudarem de resultado. */
export async function registrarPlano(db: TitaDatabase, agora: Date): Promise<boolean> {
  const { rotinas, salvo } = await ler(db);
  const dias = diasDasRotinas(rotinas);
  if (salvo?.manual || (!salvo && !dias.length)) return false;
  return gravar(db, dias, false, agora, rotinas);
}

/** `null` volta a seguir as rotinas. */
export async function escolherDias(
  db: TitaDatabase,
  dias: readonly DiaDaSemana[] | null,
  agora: Date,
): Promise<void> {
  const { rotinas } = await ler(db);
  await gravar(db, dias ?? diasDasRotinas(rotinas), dias !== null, agora, rotinas);
}

function gravar(
  db: TitaDatabase,
  dias: readonly DiaDaSemana[],
  manual: boolean,
  agora: Date,
  rotinas: readonly RotinaComDia[],
): Promise<boolean> {
  return db.transaction(['metadata'], 'readwrite', async (tx) => {
    const loja = tx.getStore<MetadataRecord>('metadata');
    const salvo = lerPlano((await loja.get(CHAVE_PLANO))?.value);
    const fuso = salvo?.fuso ?? fusoDoAparelho();
    const hoje = calendarioLocal(fuso)(agora);
    const desde = inicioDasRotinas(rotinas, fuso);
    const novo = comDias(salvo, dias, { hoje, fuso, manual, desde });
    if (novo === salvo) return false;
    await loja.put({ key: CHAVE_PLANO, value: novo, updatedAt: agora.toISOString() });
    return true;
  });
}
