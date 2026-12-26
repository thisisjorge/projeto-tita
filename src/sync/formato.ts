/** Formato aceito em cada coleção. O servidor recusa o resto; o aparelho confere o que baixa. */
import { isWeekday } from '../domain/weekday.js';
import { CHAVE_PLANO, lerPlano } from './constancia.js';
import { COLECOES, LIMITES, type Colecao } from './tipos.js';

type Objeto = Record<string, unknown>;

export const CHAVE_FAVORITOS = 'favorite_exercise_ids';

const objeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const texto = (valor: unknown, maximo = 300): valor is string =>
  typeof valor === 'string' && valor.length > 0 && valor.length <= maximo;
const numero = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);
const instante = (valor: unknown): boolean =>
  texto(valor, 40) && /^\d{4}-\d\d-\d\d/.test(valor) && !Number.isNaN(Date.parse(valor));
const lista = (valor: unknown, maximo: number, item: (valor: unknown) => boolean): boolean =>
  Array.isArray(valor) && valor.length <= maximo && valor.every(item);

/** Só estas chaves de `metadata` sincronizam. Cronômetro, marcas do aparelho e o resto ficam. */
const AJUSTES: readonly (readonly [RegExp, (valor: unknown) => boolean])[] = [
  [/^favorite_exercise_ids$/, (valor) => lista(valor, 5000, (id) => texto(id, 160))],
  [
    /^settings:advanced_tracking$/,
    (valor) => objeto(valor) && Object.values(valor).every((item) => typeof item === 'boolean'),
  ],
  [/^plan:year:\d{4}$/, (valor) => objeto(valor) && numero(valor.year)],
  [new RegExp(`^${CHAVE_PLANO}$`), (valor) => lerPlano(valor) !== null],
];

export const ajusteSincroniza = (chave: string): boolean =>
  AJUSTES.some(([padrao]) => padrao.test(chave));

const FORMATOS: Record<Colecao, (dados: Objeto) => boolean> = {
  treinos: (dados) =>
    texto(dados.title) &&
    instante(dados.startedAt) &&
    instante(dados.completedAt) &&
    numero(dados.activeDurationMs) &&
    numero(dados.revision) &&
    lista(
      dados.exercises,
      200,
      (exercicio) =>
        objeto(exercicio) &&
        texto(exercicio.exerciseId) &&
        texto(exercicio.exerciseName) &&
        lista(exercicio.sets, 200, objeto),
    ),
  rotinas: (dados) =>
    texto(dados.name) &&
    instante(dados.updatedAt) &&
    (dados.weekday == null || isWeekday(dados.weekday)) &&
    lista(
      dados.exercises,
      200,
      (exercicio) =>
        objeto(exercicio) && texto(exercicio.exerciseId) && lista(exercicio.sets, 200, objeto),
    ),
  programas: (dados) =>
    texto(dados.name) && instante(dados.updatedAt) && lista(dados.weeks, 520, objeto),
  exercicios: (dados) =>
    texto(dados.name) && instante(dados.updatedAt) && dados.source === 'custom',
  medidas: (dados) =>
    texto(dados.metric) && numero(dados.value) && instante(dados.capturedAt) && 'unit' in dados,
  ajustes: ({ key, value }) =>
    typeof key === 'string' &&
    AJUSTES.some(([padrao, confere]) => padrao.test(key) && confere(value)),
};

export const colecaoValida = (valor: unknown): valor is Colecao =>
  (COLECOES as readonly unknown[]).includes(valor);

export const idValido = (valor: unknown): valor is string =>
  // eslint-disable-next-line no-control-regex
  texto(valor, 160) && !/[\u0000-\u001f]/.test(valor);

/** Devolve o motivo da recusa, ou `null` quando o registro serve. */
export function motivoDaRecusa(colecao: Colecao, id: string, json: string): string | null {
  if (json.length > LIMITES.bytesPorRegistro) return 'grande demais';
  let dados: unknown;
  try {
    dados = JSON.parse(json);
  } catch {
    return 'não é JSON';
  }
  if (!objeto(dados)) return 'formato inválido';
  if ((colecao === 'ajustes' ? dados.key : dados.id) !== id) return 'identificador diferente';
  return FORMATOS[colecao](dados) ? null : 'formato inválido';
}

/** JSON com as chaves em ordem, para o mesmo conteúdo dar sempre o mesmo texto. */
export function jsonCanonico(valor: unknown): string {
  return JSON.stringify(valor, (_chave, item: unknown) =>
    objeto(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((chave) => [chave, item[chave]]),
        )
      : item,
  );
}

/** Impressão digital de 106 bits para notar mudança. Não serve para segurança. */
export function impressao(conteudo: string): string {
  const metade = (semente: number): string => {
    let a = 0xdeadbeef ^ semente;
    let b = 0x41c6ce57 ^ semente;
    for (let i = 0; i < conteudo.length; i++) {
      const codigo = conteudo.charCodeAt(i);
      a = Math.imul(a ^ codigo, 2654435761);
      b = Math.imul(b ^ codigo, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${metade(1)}.${metade(2)}`;
}
