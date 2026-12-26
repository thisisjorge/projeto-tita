import {
  CHAVE_PLANO,
  calcularConstancia,
  planoDaPessoa,
  rotinasValendo,
  type ProgramaDeTreino,
  type RotinaComDia,
} from '../../../src/sync/constancia.js';
import type { PessoaDoGrupo } from '../../../src/sync/tipos.js';
import type { Contexto, Sessao } from './tipos.js';

/** Uns quatro anos treinando cinco vezes por semana. */
const TREINOS_LIDOS = 1000;

/**
 * Constância de quem divide o grupo com a pessoa da sessão. As consultas só tiram do banco título,
 * início e duração do treino e os dias das rotinas: carga, medida e anotação nem chegam aqui.
 */
export async function constanciaDoGrupo(
  { db, agora }: Contexto,
  sessao: Sessao,
): Promise<PessoaDoGrupo[]> {
  const { results: pessoas } = await db
    .prepare(
      `SELECT outra.id, outra.nome, outra.compartilha FROM contas AS eu
       JOIN contas AS outra ON outra.grupo_id = eu.grupo_id AND outra.id <> eu.id
       WHERE eu.id = ?1 AND outra.usuario IS NOT NULL ORDER BY outra.nome LIMIT 10`,
    )
    .bind(sessao.contaId)
    .all<{ id: string; nome: string; compartilha: number }>();

  return Promise.all(
    pessoas.map(async ({ id, nome, compartilha }) => {
      if (compartilha !== 1) return { nome, compartilha: false, constancia: null };
      const [treinos, rotinas, programas, plano] = await db.batch<Record<string, unknown>>([
        db
          .prepare(
            `SELECT json_extract(dados, '$.startedAt') AS inicio,
                    substr(json_extract(dados, '$.title'), 1, 80) AS titulo,
                    json_extract(dados, '$.activeDurationMs') AS duracaoMs
             FROM registros
             WHERE conta_id = ?1 AND colecao = 'treinos' AND excluido = 0
             ORDER BY inicio DESC LIMIT ${TREINOS_LIDOS}`,
          )
          .bind(id),
        db
          .prepare(
            `SELECT json_extract(dados, '$.weekday') AS weekday,
                    json_extract(dados, '$.optional') AS optional,
                    json_extract(dados, '$.deletedAt') AS deletedAt,
                    json_extract(dados, '$.programId') AS programId,
                    json_extract(dados, '$.createdAt') AS createdAt
             FROM registros WHERE conta_id = ?1 AND colecao = 'rotinas' AND excluido = 0`,
          )
          .bind(id),
        db
          .prepare(
            `SELECT id, json_extract(dados, '$.active') AS active,
                    json_extract(dados, '$.deletedAt') AS deletedAt
             FROM registros WHERE conta_id = ?1 AND colecao = 'programas' AND excluido = 0`,
          )
          .bind(id),
        db
          .prepare(
            `SELECT json_extract(dados, '$.value') AS valor FROM registros
             WHERE conta_id = ?1 AND colecao = 'ajustes' AND id = ?2 AND excluido = 0`,
          )
          .bind(id, CHAVE_PLANO),
      ]);
      const salvo = plano?.results[0]?.valor;
      return {
        nome,
        compartilha: true,
        constancia: calcularConstancia(
          treinos!.results as unknown as { inicio: string; titulo: string; duracaoMs: number }[],
          planoDaPessoa(
            typeof salvo === 'string' ? JSON.parse(salvo) : null,
            rotinasValendo(
              rotinas!.results as unknown as RotinaComDia[],
              programas!.results as unknown as ProgramaDeTreino[],
            ),
            'America/Sao_Paulo',
          ),
          new Date(agora),
        ),
      };
    }),
  );
}

export async function compartilhar(
  { db }: Contexto,
  sessao: Sessao,
  ativo: boolean,
): Promise<void> {
  await db
    .prepare('UPDATE contas SET compartilha = ?1 WHERE id = ?2')
    .bind(ativo ? 1 : 0, sessao.contaId)
    .run();
}
