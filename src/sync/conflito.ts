import type { Mudanca } from './tipos.js';

export interface VersaoGuardada {
  readonly seq: number;
  readonly editadoEm: number;
  readonly dados: string | null;
}

/**
 * Decide o que fazer com uma mudança diante do que o servidor já tem.
 *
 * Sem conflito (o aparelho conhecia a última versão), a mudança entra. Com conflito, vale a edição
 * mais recente do registro. Treino concluído tem regra própria: em conflito, existir ganha de
 * apagar, e entre duas correções vale a de maior revisão.
 */
export function resolver(
  atual: VersaoGuardada | null,
  mudanca: Mudanca,
): 'aplicar' | 'igual' | 'manter' {
  if (!atual) return mudanca.dados === null ? 'igual' : 'aplicar';
  if (atual.dados === mudanca.dados) return 'igual';
  if (mudanca.base === atual.seq) return 'aplicar';
  if (mudanca.colecao === 'treinos') {
    if (mudanca.dados === null) return 'manter';
    if (atual.dados === null) return 'aplicar';
    const diferenca = revisao(mudanca.dados) - revisao(atual.dados);
    if (diferenca !== 0) return diferenca > 0 ? 'aplicar' : 'manter';
  }
  return mudanca.editadoEm > atual.editadoEm ? 'aplicar' : 'manter';
}

const revisao = (json: string): number => {
  const valor = (JSON.parse(json) as { revision?: unknown }).revision;
  return typeof valor === 'number' ? valor : 0;
};
