import { resolver } from '../../../src/sync/conflito.js';
import { colecaoValida, idValido, motivoDaRecusa } from '../../../src/sync/formato.js';
import {
  LIMITES,
  type Mudanca,
  type RegistroRemoto,
  type RespostaSync,
  type ResultadoMudanca,
} from '../../../src/sync/tipos.js';
import { Falha } from './http.js';
import type { Contexto } from './tipos.js';

interface Linha {
  colecao: Mudanca['colecao'];
  id: string;
  seq: number;
  editado_em: number;
  dados: string | null;
}

const inteiro = (valor: unknown): valor is number =>
  Number.isSafeInteger(valor) && Number(valor) >= 0;
const chaveDe = ({ colecao, id }: { colecao: string; id: string }): string => `${colecao}|${id}`;

function lerMudancas(valor: unknown, agora: number): Mudanca[] {
  if (!Array.isArray(valor) || valor.length > LIMITES.mudancasPorLote) {
    throw new Falha(400, 'formato', 'Formato inválido.');
  }
  const vistas = new Set<string>();
  return valor.map((item: Partial<Mudanca> | null) => {
    const { colecao, id, base, editadoEm, dados } = item ?? {};
    if (
      !colecaoValida(colecao) ||
      !idValido(id) ||
      !inteiro(base) ||
      !inteiro(editadoEm) ||
      (dados !== null && typeof dados !== 'string') ||
      vistas.has(chaveDe({ colecao, id }))
    ) {
      throw new Falha(400, 'formato', 'Formato inválido.');
    }
    vistas.add(chaveDe({ colecao, id }));
    // Relógio adiantado não pode ganhar todos os conflitos daqui para a frente.
    return { colecao, id, base, editadoEm: Math.min(editadoEm, agora), dados };
  });
}

const remoto = ({ colecao, id, seq, dados }: Linha): RegistroRemoto => ({
  colecao,
  id,
  seq,
  dados,
});

/** Recebe as mudanças do aparelho e devolve o que ele ainda não viu. Tudo filtrado pela conta. */
export async function sincronizar(
  { db, agora }: Contexto,
  contaId: string,
  corpo: Record<string, unknown>,
): Promise<RespostaSync> {
  const { cursor } = corpo;
  if (!inteiro(cursor)) throw new Falha(400, 'formato', 'Formato inválido.');
  const mudancas = lerMudancas(corpo.mudancas, agora);
  const resultados = mudancas.length ? await receber({ db, agora }, contaId, mudancas) : [];
  const recemGravados = new Set(
    resultados.flatMap((resultado) => (resultado.tipo === 'aceita' ? [resultado.seq] : [])),
  );

  const pagina = 60;
  const { results } = await db
    .prepare(
      `SELECT colecao, id, seq, editado_em, dados FROM registros
       WHERE conta_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ${pagina + 1}`,
    )
    .bind(contaId, cursor)
    .all<Linha>();
  const novidades: RegistroRemoto[] = [];
  let bytes = 0;
  let novoCursor = cursor;
  let mais = false;
  for (const [indice, linha] of results.entries()) {
    const tamanho = linha.dados?.length ?? 0;
    if (indice === pagina || (novidades.length && bytes + tamanho > LIMITES.bytesPorLote)) {
      mais = true;
      break;
    }
    novoCursor = linha.seq;
    if (recemGravados.has(linha.seq)) continue;
    bytes += tamanho;
    novidades.push(remoto(linha));
  }
  return { resultados, novidades, cursor: novoCursor, mais };
}

async function receber(
  { db }: Pick<Contexto, 'db' | 'agora'>,
  contaId: string,
  mudancas: readonly Mudanca[],
): Promise<ResultadoMudanca[]> {
  const { results: linhas } = await db
    .prepare(
      `SELECT r.colecao, r.id, r.seq, r.editado_em, r.dados
       FROM json_each(?2) AS pedido
       CROSS JOIN registros AS r
         ON r.conta_id = ?1
        AND r.colecao = json_extract(pedido.value, '$[0]')
        AND r.id = json_extract(pedido.value, '$[1]')`,
    )
    .bind(contaId, JSON.stringify(mudancas.map(({ colecao, id }) => [colecao, id])))
    .all<Linha>();
  const guardados = new Map(linhas.map((linha) => [chaveDe(linha), linha]));

  if (mudancas.some((mudanca) => mudanca.dados !== null && !guardados.has(chaveDe(mudanca)))) {
    const total = await db
      .prepare('SELECT COUNT(*) AS total FROM registros WHERE conta_id = ?1')
      .bind(contaId)
      .first<{ total: number }>();
    if ((total?.total ?? 0) >= LIMITES.registrosPorConta) {
      throw new Falha(507, 'cheia', 'Sua conta chegou ao limite de registros.');
    }
  }

  const aplicar: { indice: number; mudanca: Mudanca; visto: number }[] = [];
  const resultados: ResultadoMudanca[] = mudancas.map((mudanca, indice) => {
    const { colecao, id, dados } = mudanca;
    const motivo = dados === null ? null : motivoDaRecusa(colecao, id, dados);
    if (motivo) return { tipo: 'recusada', motivo };
    const linha = guardados.get(chaveDe(mudanca)) ?? null;
    const decisao = resolver(
      linha && { seq: linha.seq, editadoEm: linha.editado_em, dados: linha.dados },
      mudanca,
    );
    if (decisao === 'igual') return { tipo: 'aceita', seq: linha?.seq ?? 0 };
    if (decisao === 'manter') return { tipo: 'mantida', registro: remoto(linha!) };
    aplicar.push({ indice, mudanca, visto: linha?.seq ?? -1 });
    return { tipo: 'repetir' };
  });
  if (!aplicar.length) return resultados;

  // O lote é uma transação. Se outro aparelho gravou o mesmo registro depois da nossa leitura, o
  // `seq` não bate, nada muda nele e a mudança volta como "repetir".
  const gravados = await db.batch<{ seq: number }>([
    db.prepare('UPDATE contas SET seq = seq + ?1 WHERE id = ?2').bind(aplicar.length, contaId),
    ...aplicar.map(({ mudanca, visto }, ordem) =>
      db
        .prepare(
          `INSERT INTO registros (conta_id, colecao, id, seq, excluido, editado_em, dados)
           VALUES (?1, ?2, ?3, (SELECT seq FROM contas WHERE id = ?1) - ?4, ?5, ?6, ?7)
           ON CONFLICT (conta_id, colecao, id) DO UPDATE SET
             seq = excluded.seq, excluido = excluded.excluido,
             editado_em = excluded.editado_em, dados = excluded.dados
           WHERE registros.seq = ?8
           RETURNING seq`,
        )
        .bind(
          contaId,
          mudanca.colecao,
          mudanca.id,
          aplicar.length - 1 - ordem,
          mudanca.dados === null ? 1 : 0,
          mudanca.editadoEm,
          mudanca.dados,
          visto,
        ),
    ),
  ]);
  aplicar.forEach(({ indice }, ordem) => {
    const seq = gravados[ordem + 1]?.results[0]?.seq;
    if (seq !== undefined) resultados[indice] = { tipo: 'aceita', seq };
  });
  return resultados;
}
