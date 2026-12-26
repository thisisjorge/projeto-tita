/**
 * Regra de constância. Módulo puro: datas locais em texto (AAAA-MM-DD), sem relógio e sem banco.
 * O mesmo código roda no aparelho e no servidor.
 */
import { WEEKDAYS } from '../domain/weekday.js';

/** 0 é segunda e 6 é domingo, na ordem de WEEKDAYS. */
export type DiaDaSemana = number;

export interface VersaoDoPlano {
  /** Segunda-feira em que estes dias passaram a valer. */
  readonly desde: string;
  readonly dias: readonly DiaDaSemana[];
}

/** Guardado nos ajustes da pessoa. Mudar o plano hoje não reescreve as semanas passadas. */
export interface PlanoDeDias {
  readonly fuso: string;
  /** `true` quando a pessoa escolheu os dias. Senão eles seguem os dias das rotinas. */
  readonly manual: boolean;
  readonly versoes: readonly VersaoDoPlano[];
}

export interface DiaTreinado {
  readonly data: string;
  readonly rotina: string;
  readonly minutos: number;
  readonly planejado: boolean;
}

export interface SemanaDeTreino {
  /** Segunda-feira. */
  readonly inicio: string;
  /** Dias diferentes com treino. Dois treinos no mesmo dia contam um. */
  readonly feitos: number;
  readonly planejados: number;
  readonly cumprida: boolean;
  readonly emAndamento: boolean;
}

export interface Constancia {
  readonly semana: SemanaDeTreino;
  /** Da mais antiga para a atual. */
  readonly semanas: readonly SemanaDeTreino[];
  /** Semanas cumpridas seguidas. A semana em andamento só entra depois de cumprida. */
  readonly sequencia: number;
  readonly melhorSequencia: number;
  /** Do mais recente para o mais antigo, dentro das semanas acima. */
  readonly dias: readonly DiaTreinado[];
}

export interface TreinoFeito {
  readonly inicio: string;
  readonly titulo: string;
  readonly duracaoMs: number;
}

export interface RotinaComDia {
  readonly weekday?: string | null;
  readonly optional?: boolean | null;
  readonly deletedAt?: string | null;
}

export const CHAVE_PLANO = 'constancia:plano';
const DESDE_SEMPRE = '0001-01-01';
const DIA_MS = 86_400_000;

const paraNumero = (data: string): number => Math.round(Date.parse(`${data}T00:00:00Z`) / DIA_MS);
const paraData = (numero: number): string => new Date(numero * DIA_MS).toISOString().slice(0, 10);
/** 1970-01-01 foi quinta-feira. */
const diaDaSemana = (numero: number): DiaDaSemana => (((numero + 3) % 7) + 7) % 7;
const segundaDe = (numero: number): number => numero - diaDaSemana(numero);

export const segundaDaSemana = (data: string): string => paraData(segundaDe(paraNumero(data)));

export function fusoValido(fuso: unknown): fuso is string {
  if (typeof fuso !== 'string' || !fuso || fuso.length > 60) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

/** Converte instantes para o dia do calendário de quem treinou. */
export function calendarioLocal(fuso: string): (instante: Date) => string {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (instante) => {
    const [mes, dia, ano] = formato.format(instante).split('/');
    return `${ano}-${mes}-${dia}`;
  };
}

export function diasDasRotinas(rotinas: readonly RotinaComDia[]): DiaDaSemana[] {
  const dias = new Set<number>();
  for (const { weekday, optional, deletedAt } of rotinas) {
    const dia = (WEEKDAYS as readonly string[]).indexOf(weekday ?? '');
    if (dia >= 0 && !optional && !deletedAt) dias.add(dia);
  }
  return [...dias].sort();
}

export function lerPlano(valor: unknown): PlanoDeDias | null {
  const plano = valor as PlanoDeDias | null;
  if (!plano || typeof plano !== 'object' || !fusoValido(plano.fuso)) return null;
  if (typeof plano.manual !== 'boolean' || !Array.isArray(plano.versoes)) return null;
  const validas = plano.versoes.every(
    (versao: VersaoDoPlano | null) =>
      typeof versao?.desde === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(versao.desde) &&
      Array.isArray(versao.dias) &&
      versao.dias.length <= 7 &&
      versao.dias.every((dia) => Number.isInteger(dia) && dia >= 0 && dia <= 6),
  );
  return validas && plano.versoes.length > 0 && plano.versoes.length <= 500 ? plano : null;
}

/** Plano com os novos dias valendo desde a segunda desta semana, ou o mesmo se nada mudou. */
export function comDias(
  plano: PlanoDeDias | null,
  dias: readonly DiaDaSemana[],
  opcoes: { hoje: string; fuso: string; manual: boolean },
): PlanoDeDias {
  const novos = [...new Set(dias)].sort();
  const { fuso, manual } = opcoes;
  if (!plano) return { fuso, manual, versoes: [{ desde: DESDE_SEMPRE, dias: novos }] };
  if (String(plano.versoes.at(-1)?.dias) === String(novos)) {
    return plano.manual === manual ? plano : { ...plano, manual };
  }
  const desde = segundaDaSemana(opcoes.hoje);
  const anteriores = plano.versoes.filter((versao) => versao.desde < desde);
  return { ...plano, manual, versoes: [...anteriores, { desde, dias: novos }].slice(-500) };
}

/** O plano salvo, ou um montado na hora com os dias das rotinas. */
export function planoDaPessoa(
  salvo: unknown,
  rotinas: readonly RotinaComDia[],
  fusoPadrao: string,
): PlanoDeDias {
  return (
    lerPlano(salvo) ?? {
      fuso: fusoPadrao,
      manual: false,
      versoes: [{ desde: DESDE_SEMPRE, dias: diasDasRotinas(rotinas) }],
    }
  );
}

export function calcularConstancia(
  treinos: readonly TreinoFeito[],
  plano: PlanoDeDias,
  agora: Date,
  quantasSemanas = 12,
): Constancia {
  const local = calendarioLocal(plano.fuso);
  const hoje = paraNumero(local(agora));
  const versoes = [...plano.versoes].sort((a, b) => (a.desde < b.desde ? -1 : 1));
  const diasDoPlano = (segunda: number): readonly DiaDaSemana[] => {
    const data = paraData(segunda);
    return versoes.filter(({ desde }) => desde <= data).at(-1)?.dias ?? [];
  };

  const feitos: DiaTreinado[] = [];
  const porSemana = new Map<number, Set<number>>();
  let primeiro = hoje;
  for (const treino of treinos) {
    const instante = new Date(treino.inicio);
    if (Number.isNaN(instante.getTime())) continue;
    const data = local(instante);
    const dia = paraNumero(data);
    // Relógio adiantado não cria treino no futuro.
    if (dia > hoje) continue;
    const segunda = segundaDe(dia);
    primeiro = Math.min(primeiro, dia);
    porSemana.set(segunda, (porSemana.get(segunda) ?? new Set()).add(dia));
    feitos.push({
      data,
      rotina: treino.titulo,
      minutos: Math.max(0, Math.round(treino.duracaoMs / 60_000)),
      planejado: diasDoPlano(segunda).includes(diaDaSemana(dia)),
    });
  }

  const atual = segundaDe(hoje);
  const semanas: SemanaDeTreino[] = [];
  let corrente = 0;
  let melhorSequencia = 0;
  for (let segunda = segundaDe(primeiro); segunda <= atual; segunda += 7) {
    // Quem começou no meio da semana responde só pelos dias que ainda restavam nela.
    const planejados = diasDoPlano(segunda).filter((dia) => segunda + dia >= primeiro).length;
    const quantos = porSemana.get(segunda)?.size ?? 0;
    const cumprida = planejados > 0 && quantos >= planejados;
    const emAndamento = segunda === atual;
    // Semana sem nada planejado é descanso: não soma nem quebra.
    if (cumprida) corrente += 1;
    else if (planejados > 0 && !emAndamento) corrente = 0;
    melhorSequencia = Math.max(melhorSequencia, corrente);
    semanas.push({
      inicio: paraData(segunda),
      feitos: quantos,
      planejados,
      cumprida,
      emAndamento,
    });
  }

  const visiveis = semanas.slice(-Math.max(1, quantasSemanas));
  const desde = visiveis[0]!.inicio;
  return {
    semana: semanas.at(-1)!,
    semanas: visiveis,
    sequencia: corrente,
    melhorSequencia,
    dias: feitos
      .filter(({ data }) => data >= desde)
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)),
  };
}
