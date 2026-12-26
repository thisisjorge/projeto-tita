import type { ConviteEnviado, ConviteNovo } from '../../../src/sync/tipos.js';
import { Falha } from './http.js';
import { gastarTentativa } from './limites.js';
import { aleatorio, sha256 } from './segredos.js';
import type { Contexto, Sessao } from './tipos.js';

type Corpo = Record<string, unknown>;

const DIAS = 14;
const MAXIMO_DE_PESSOAS = 50;
const MAXIMO_DE_REGISTROS = 200;

const validade = (agora: number): number => agora + DIAS * 86_400_000;

async function exigirPermissao({ db }: Contexto, { contaId }: Sessao) {
  const conta = await db
    .prepare('SELECT grupo_id FROM contas WHERE id = ?1 AND pode_convidar = 1')
    .bind(contaId)
    .first<{ grupo_id: string | null }>();
  if (!conta) throw new Falha(403, 'sem-permissao', 'Sua conta não pode convidar pessoas.');
  return conta;
}

/** Carga é de quem treina. O treino vai para a outra pessoa só com a receita. */
export function semCargas(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(semCargas);
  if (!valor || typeof valor !== 'object') return valor;
  return Object.fromEntries(
    Object.entries(valor)
      .filter(([campo]) => !/weight|^(target)?load(kg)?$/i.test(campo))
      .map(([campo, dentro]) => [campo, semCargas(dentro)]),
  );
}

async function meuTreino({ db }: Contexto, contaId: string) {
  const { results } = await db
    .prepare(
      `SELECT colecao, id, dados FROM registros
       WHERE conta_id = ?1 AND excluido = 0 AND colecao IN ('rotinas', 'programas', 'exercicios')
       ORDER BY seq LIMIT ?2`,
    )
    .bind(contaId, MAXIMO_DE_REGISTROS)
    .all<{ colecao: string; id: string; dados: string }>();
  return results.map(({ colecao, id, dados }) => ({
    colecao,
    id,
    dados: JSON.stringify(semCargas(JSON.parse(dados))),
  }));
}

export async function convidar(
  contexto: Contexto,
  sessao: Sessao,
  corpo: Corpo,
): Promise<ConviteNovo> {
  const { db, agora } = contexto;
  const { grupo_id: grupo } = await exigirPermissao(contexto, sessao);
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().replace(/\s+/g, ' ') : '';
  if (!nome || nome.length > 40) {
    throw new Falha(400, 'nome', 'Escreva o nome da pessoa, com até 40 letras.');
  }
  await gastarTentativa(contexto, [
    { chave: `convidar|${sessao.contaId}`, maximo: 20, minutos: 60 },
  ]);
  const total = await db
    .prepare('SELECT count(*) AS pessoas FROM contas WHERE convidada_por = ?1')
    .bind(sessao.contaId)
    .first<{ pessoas: number }>();
  if ((total?.pessoas ?? 0) >= MAXIMO_DE_PESSOAS) {
    throw new Falha(400, 'limite', `Dá para convidar até ${MAXIMO_DE_PESSOAS} pessoas.`);
  }

  const treino = corpo.comTreino === true ? await meuTreino(contexto, sessao.contaId) : [];
  const conta = aleatorio(12);
  const codigo = aleatorio();
  await db.batch([
    db
      .prepare(
        `INSERT INTO contas (id, nome, grupo_id, seq, criada_em, convidada_por)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      )
      .bind(
        conta,
        nome,
        corpo.noGrupo === true ? grupo : null,
        treino.length,
        agora,
        sessao.contaId,
      ),
    db
      .prepare(
        `INSERT INTO convites (codigo_hash, conta_id, tipo, expira_em)
         VALUES (?1, ?2, 'entrada', ?3)`,
      )
      .bind(await sha256(codigo), conta, validade(agora)),
    ...treino.map(({ colecao, id, dados }, indice) =>
      db
        .prepare(
          `INSERT INTO registros (conta_id, colecao, id, seq, editado_em, dados)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
        )
        .bind(conta, colecao, id, indice + 1, agora, dados),
    ),
  ]);
  return { id: conta, nome, codigo, expiraEm: validade(agora) };
}

export async function listarConvites(
  contexto: Contexto,
  sessao: Sessao,
): Promise<ConviteEnviado[]> {
  await exigirPermissao(contexto, sessao);
  const { results } = await contexto.db
    .prepare(
      `SELECT c.id, c.nome, c.usuario IS NOT NULL AS entrou,
         (SELECT max(expira_em) FROM convites v
          WHERE v.conta_id = c.id AND v.usado_em IS NULL) AS expira
       FROM contas c WHERE c.convidada_por = ?1 ORDER BY c.criada_em DESC, c.id`,
    )
    .bind(sessao.contaId)
    .all<{ id: string; nome: string; entrou: number; expira: number | null }>();
  return results.map(({ id, nome, entrou, expira }) => ({
    id,
    nome,
    situacao: entrou ? 'entrou' : (expira ?? 0) > contexto.agora ? 'esperando' : 'vencido',
  }));
}

/** Só alcança convite meu que ninguém aceitou: não serve para tomar a conta de quem já entrou. */
async function conviteAberto({ db }: Contexto, { contaId }: Sessao, id: unknown) {
  const conta =
    typeof id === 'string'
      ? await db
          .prepare(
            'SELECT id, nome FROM contas WHERE id = ?1 AND convidada_por = ?2 AND usuario IS NULL',
          )
          .bind(id, contaId)
          .first<{ id: string; nome: string }>()
      : null;
  if (!conta) throw new Falha(404, 'convite', 'Esta pessoa já entrou ou o convite foi cancelado.');
  return conta;
}

/** O link antigo para de valer. O código nunca fica guardado, então não há como mostrar o mesmo. */
export async function refazerConvite(
  contexto: Contexto,
  sessao: Sessao,
  corpo: Corpo,
): Promise<ConviteNovo> {
  await exigirPermissao(contexto, sessao);
  const { id, nome } = await conviteAberto(contexto, sessao, corpo.id);
  const codigo = aleatorio();
  const expiraEm = validade(contexto.agora);
  await contexto.db.batch([
    contexto.db.prepare('DELETE FROM convites WHERE conta_id = ?1 AND usado_em IS NULL').bind(id),
    contexto.db
      .prepare(
        `INSERT INTO convites (codigo_hash, conta_id, tipo, expira_em)
         SELECT ?1, id, 'entrada', ?3 FROM contas WHERE id = ?2 AND usuario IS NULL`,
      )
      .bind(await sha256(codigo), id, expiraEm),
  ]);
  return { id, nome, codigo, expiraEm };
}

export async function cancelarConvite(
  contexto: Contexto,
  sessao: Sessao,
  corpo: Corpo,
): Promise<void> {
  await exigirPermissao(contexto, sessao);
  const { id } = await conviteAberto(contexto, sessao, corpo.id);
  const aberta = '(SELECT id FROM contas WHERE id = ?1 AND usuario IS NULL)';
  await contexto.db.batch([
    contexto.db.prepare(`DELETE FROM registros WHERE conta_id = ${aberta}`).bind(id),
    contexto.db.prepare(`DELETE FROM convites WHERE conta_id = ${aberta}`).bind(id),
    contexto.db.prepare('DELETE FROM contas WHERE id = ?1 AND usuario IS NULL').bind(id),
  ]);
}
