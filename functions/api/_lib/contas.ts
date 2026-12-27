import { problemaNoUsuario } from '../../../src/sync/credencial.js';
import type { Aparelho, Conta, Convite } from '../../../src/sync/tipos.js';
import { Falha } from './http.js';
import { chaveDoIp, gastarTentativa, perdoarTentativa, type Limite } from './limites.js';
import { PROVA_FALSA, chaveValida, conferirProva, criarProva, sha256 } from './segredos.js';
import { abrirSessao } from './sessao.js';
import type { Contexto, Sessao } from './tipos.js';

type Corpo = Record<string, unknown>;

const senhaErrada = (): Falha => new Falha(401, 'credencial', 'Usuário ou senha incorretos.');
const conviteInvalido = (): Falha =>
  new Falha(404, 'convite', 'Este convite não vale mais. Peça um novo.');

export async function buscarConta({ db }: Contexto, contaId: string): Promise<Conta> {
  const linha = await db
    .prepare(
      `SELECT c.id, c.nome, c.usuario, c.compartilha, c.pode_convidar AS podeConvidar,
              c.zoeira, g.nome AS grupo
       FROM contas c LEFT JOIN grupos g ON g.id = c.grupo_id WHERE c.id = ?1`,
    )
    .bind(contaId)
    .first<
      Omit<Conta, 'compartilha' | 'podeConvidar' | 'zoeira'> & {
        compartilha: number;
        podeConvidar: number;
        zoeira: number;
      }
    >();
  if (!linha) throw new Falha(401, 'sem-sessao', 'Entre de novo na sua conta.');
  return {
    ...linha,
    compartilha: linha.compartilha === 1,
    podeConvidar: linha.podeConvidar === 1,
    zoeira: linha.zoeira === 1,
  };
}

/** Confere usuário e senha já contando a tentativa. Devolve o id da conta. */
async function conferirSenha(contexto: Contexto, usuario: string, chave: string): Promise<string> {
  const ip = await chaveDoIp(contexto.pedido);
  const daqui = `entrar|${ip}|${usuario}`;
  const limites: Limite[] = [
    { chave: daqui, maximo: 6, minutos: 15 },
    { chave: `ip|${ip}`, maximo: 30, minutos: 15 },
    { chave: `usuario|${usuario}`, maximo: 40, minutos: 60 },
  ];
  await gastarTentativa(contexto, limites);
  const conta = await contexto.db
    .prepare('SELECT id, senha_sal, senha_prova FROM contas WHERE usuario = ?1')
    .bind(usuario)
    .first<{ id: string; senha_sal: string; senha_prova: string }>();
  const certa = await conferirProva(
    chave,
    conta?.senha_sal ?? PROVA_FALSA.sal,
    conta?.senha_prova ?? PROVA_FALSA.prova,
  );
  if (!conta || !certa) throw senhaErrada();
  await perdoarTentativa(contexto, limites, daqui);
  return conta.id;
}

export async function entrar(contexto: Contexto, corpo: Corpo) {
  const { usuario, chave, aparelho } = corpo;
  if (typeof usuario !== 'string' || problemaNoUsuario(usuario) || !chaveValida(chave)) {
    throw senhaErrada();
  }
  const contaId = await conferirSenha(contexto, usuario.trim().toLowerCase(), chave);
  return {
    conta: await buscarConta(contexto, contaId),
    cookie: await abrirSessao(contexto, contaId, aparelho),
  };
}

async function hashDoConvite(contexto: Contexto, codigo: unknown): Promise<string> {
  await gastarTentativa(contexto, [
    { chave: `convite|${await chaveDoIp(contexto.pedido)}`, maximo: 30, minutos: 15 },
  ]);
  if (typeof codigo !== 'string' || !/^[\w-]{40,64}$/.test(codigo)) throw conviteInvalido();
  return sha256(codigo);
}

const buscarConvite = ({ db, agora }: Contexto, hash: string) =>
  db
    .prepare(
      `SELECT v.tipo, c.id, c.nome, c.usuario, g.nome AS grupo
       FROM convites v JOIN contas c ON c.id = v.conta_id
       LEFT JOIN grupos g ON g.id = c.grupo_id
       WHERE v.codigo_hash = ?1 AND v.usado_em IS NULL AND v.expira_em > ?2`,
    )
    .bind(hash, agora)
    .first<Convite & { id: string }>();

export async function verConvite(contexto: Contexto, corpo: Corpo): Promise<Convite> {
  const convite = await buscarConvite(contexto, await hashDoConvite(contexto, corpo.codigo));
  if (!convite) throw conviteInvalido();
  const { nome, tipo, usuario, grupo } = convite;
  return { nome, tipo, usuario, grupo };
}

export async function aceitarConvite(contexto: Contexto, corpo: Corpo) {
  const { db, agora } = contexto;
  const hash = await hashDoConvite(contexto, corpo.codigo);
  const convite = await buscarConvite(contexto, hash);
  if (!convite) throw conviteInvalido();
  const { chave } = corpo;
  // Na recuperação o usuário é o de sempre: a chave foi derivada com ele.
  const usuario =
    convite.usuario ??
    (typeof corpo.usuario === 'string' ? corpo.usuario.trim().toLowerCase() : '');
  const problema = problemaNoUsuario(usuario);
  if (problema) throw new Falha(400, 'usuario', problema);
  if (!chaveValida(chave)) throw new Falha(400, 'formato', 'Formato inválido.');

  const { sal, prova } = await criarProva(chave);
  const vale = `(SELECT conta_id FROM convites
                 WHERE codigo_hash = ?1 AND usado_em IS NULL AND expira_em > ?2)`;
  const compartilha = typeof corpo.compartilhar === 'boolean' ? Number(corpo.compartilhar) : null;
  let usados: { conta_id: string }[] | undefined;
  try {
    // Uma transação só: se o usuário já existe, o convite continua valendo; se dois pedidos chegam
    // juntos, o segundo não encontra convite aberto e não muda nada.
    const lote = await db.batch<{ conta_id: string }>([
      db
        .prepare(
          `UPDATE contas SET usuario = ?3, senha_sal = ?4, senha_prova = ?5,
             compartilha = COALESCE(?6, compartilha) WHERE id = ${vale}`,
        )
        .bind(hash, agora, usuario, sal, prova, compartilha),
      db.prepare(`DELETE FROM sessoes WHERE conta_id = ${vale}`).bind(hash, agora),
      db
        .prepare(
          `UPDATE convites SET usado_em = ?2
           WHERE codigo_hash = ?1 AND usado_em IS NULL AND expira_em > ?2 RETURNING conta_id`,
        )
        .bind(hash, agora),
    ]);
    usados = lote[2]?.results;
  } catch (erro) {
    if (/UNIQUE/i.test(String(erro))) {
      throw new Falha(409, 'usuario-em-uso', 'Esse usuário já existe. Escolha outro.');
    }
    throw erro;
  }
  const contaId = usados?.[0]?.conta_id;
  if (!contaId) throw conviteInvalido();
  return {
    conta: await buscarConta(contexto, contaId),
    cookie: await abrirSessao(contexto, contaId, corpo.aparelho),
  };
}

export async function trocarSenha(contexto: Contexto, sessao: Sessao, corpo: Corpo) {
  const { atual, nova } = corpo;
  if (!chaveValida(atual) || !chaveValida(nova)) {
    throw new Falha(400, 'formato', 'Formato inválido.');
  }
  try {
    await conferirSenha(contexto, sessao.usuario, atual);
  } catch (erro) {
    // 401 faria o app achar que a sessão caiu.
    if (erro instanceof Falha && erro.codigo === 'credencial') {
      throw new Falha(400, 'senha-atual', 'A senha atual está incorreta.');
    }
    throw erro;
  }
  const { sal, prova } = await criarProva(nova);
  await contexto.db.batch([
    contexto.db
      .prepare('UPDATE contas SET senha_sal = ?1, senha_prova = ?2 WHERE id = ?3')
      .bind(sal, prova, sessao.contaId),
    contexto.db
      .prepare('DELETE FROM sessoes WHERE conta_id = ?1 AND token_hash <> ?2')
      .bind(sessao.contaId, sessao.tokenHash),
  ]);
}

export async function listarAparelhos(
  { db, agora }: Contexto,
  sessao: Sessao,
): Promise<Aparelho[]> {
  const { results } = await db
    .prepare(
      `SELECT id, aparelho, usada_em FROM sessoes
       WHERE conta_id = ?1 AND expira_em > ?2 ORDER BY usada_em DESC LIMIT 50`,
    )
    .bind(sessao.contaId, agora)
    .all<{ id: string; aparelho: string; usada_em: number }>();
  return results.map(({ id, aparelho, usada_em }) => ({
    id,
    nome: aparelho,
    usadoEm: usada_em,
    atual: id === sessao.id,
  }));
}

/** Sem `aparelho`, sai deste. Com `todos`, derruba todas as sessões da conta. */
export async function sair({ db }: Contexto, sessao: Sessao, corpo: Corpo): Promise<boolean> {
  if (corpo.todos === true) {
    await db.prepare('DELETE FROM sessoes WHERE conta_id = ?1').bind(sessao.contaId).run();
    return true;
  }
  const id = typeof corpo.aparelho === 'string' ? corpo.aparelho : sessao.id;
  await db
    .prepare('DELETE FROM sessoes WHERE id = ?1 AND conta_id = ?2')
    .bind(id, sessao.contaId)
    .run();
  return id === sessao.id;
}
