import type { Constancia } from './constancia.js';

/** O que sai do aparelho. Treino em andamento, chaves de IA e cópias de segurança ficam nele. */
export const COLECOES = [
  'treinos',
  'rotinas',
  'programas',
  'exercicios',
  'medidas',
  'ajustes',
] as const;
export type Colecao = (typeof COLECOES)[number];

/** Uma mudança do aparelho. `dados` é o registro em JSON; `null` quer dizer apagado. */
export interface Mudanca {
  readonly colecao: Colecao;
  readonly id: string;
  /** `seq` do servidor que este aparelho conhecia quando mudou o registro. 0 se nenhum. */
  readonly base: number;
  readonly editadoEm: number;
  readonly dados: string | null;
}

export interface RegistroRemoto {
  readonly colecao: Colecao;
  readonly id: string;
  readonly seq: number;
  readonly dados: string | null;
}

export type ResultadoMudanca =
  | { readonly tipo: 'aceita'; readonly seq: number }
  /** O servidor ficou com outra versão. */
  | { readonly tipo: 'mantida'; readonly registro: RegistroRemoto }
  | { readonly tipo: 'recusada'; readonly motivo: string }
  /** Outro aparelho gravou no mesmo instante. Fica na fila para a próxima. */
  | { readonly tipo: 'repetir' };

export interface PedidoSync {
  readonly cursor: number;
  readonly mudancas: readonly Mudanca[];
}

export interface RespostaSync {
  /** Na mesma ordem de `mudancas`. */
  readonly resultados: readonly ResultadoMudanca[];
  readonly novidades: readonly RegistroRemoto[];
  readonly cursor: number;
  readonly mais: boolean;
}

export interface Conta {
  readonly id: string;
  readonly nome: string;
  readonly usuario: string;
  readonly compartilha: boolean;
  /** Nome do grupo, ou `null` para quem não está em nenhum. */
  readonly grupo: string | null;
  /** Pode criar convites pelo app. Falta em contas guardadas por versões antigas. */
  readonly podeConvidar?: boolean;
  /** Recebe a zoeira da IA depois do treino. Falta em contas guardadas por versões antigas. */
  readonly zoeira?: boolean;
}

/** O que vai para a IA zoar. Observações, dor e esforço anotados nunca entram. */
export interface ResumoDoTreino {
  readonly titulo: string;
  readonly minutos: number;
  readonly series: number;
  readonly cargaKg: number;
  readonly exercicios: readonly {
    readonly nome: string;
    readonly series: string;
    readonly melhor: string;
  }[];
  readonly semana: { readonly feitos: number; readonly planejados: number } | null;
  /** A última piada, para a próxima sair diferente. */
  readonly anterior?: string;
}

/** Convite recém-criado. `codigo` só aparece aqui: o servidor guarda apenas o hash. */
export interface ConviteNovo {
  readonly id: string;
  readonly nome: string;
  readonly codigo: string;
  readonly expiraEm: number;
}

export interface ConviteEnviado {
  readonly id: string;
  readonly nome: string;
  readonly situacao: 'esperando' | 'vencido' | 'entrou';
}

export interface Convite {
  readonly nome: string;
  readonly tipo: 'entrada' | 'recuperacao';
  /** Só na recuperação: o usuário que a pessoa já tinha. */
  readonly usuario: string | null;
  readonly grupo: string | null;
}

export interface Aparelho {
  readonly id: string;
  readonly nome: string;
  readonly usadoEm: number;
  readonly atual: boolean;
}

/** Tudo que alguém do grupo pode ver de outra pessoa. */
export interface PessoaDoGrupo {
  readonly nome: string;
  readonly compartilha: boolean;
  /** `null` quando a pessoa desligou o compartilhamento. */
  readonly constancia: Constancia | null;
}

export const LIMITES = {
  mudancasPorLote: 25,
  bytesPorRegistro: 200_000,
  bytesPorLote: 150_000,
  registrosPorConta: 20_000,
} as const;
