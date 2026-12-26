/**
 * Qual banco local está em uso e de quem ele é. Cada conta tem o seu banco no aparelho, então os
 * dados de duas pessoas nunca dividem o mesmo IndexedDB.
 *
 * Fica no localStorage porque o app precisa da resposta antes de abrir o banco, sem esperar.
 */
import { DATABASE_NAME } from '../repositories/indexeddb/tita-database.js';
import type { Conta } from './tipos.js';

export const CHAVE_REGISTRO = 'tita-contas-v1';

export interface RegistroDoAparelho {
  readonly conta: Conta | null;
  /** O servidor não reconhece mais a sessão. Os dados seguem no aparelho até entrar de novo. */
  readonly sessaoCaiu: boolean;
  /** Saiu sem internet: falta avisar o servidor. */
  readonly sairPendente: boolean;
  readonly bancos: Readonly<Record<string, string>>;
  /** Banco de quem usa sem conta. */
  readonly semConta: string;
}

const INICIAL: RegistroDoAparelho = {
  conta: null,
  sessaoCaiu: false,
  sairPendente: false,
  bancos: {},
  semConta: DATABASE_NAME,
};

export function lerRegistro(): RegistroDoAparelho {
  try {
    const salvo = JSON.parse(
      globalThis.localStorage.getItem(CHAVE_REGISTRO) ?? 'null',
    ) as Partial<RegistroDoAparelho> | null;
    if (salvo && typeof salvo.semConta === 'string' && typeof salvo.bancos === 'object') {
      return { ...INICIAL, ...salvo };
    }
  } catch {
    // Sem localStorage ou conteúdo estragado: segue como aparelho sem conta.
  }
  return INICIAL;
}

export function salvarRegistro(mudanca: Partial<RegistroDoAparelho>): RegistroDoAparelho {
  const novo = { ...lerRegistro(), ...mudanca };
  globalThis.localStorage.setItem(CHAVE_REGISTRO, JSON.stringify(novo));
  return novo;
}

export function bancoAtivo(registro = lerRegistro()): string {
  return (registro.conta && registro.bancos[registro.conta.id]) || registro.semConta;
}
