import { Falha } from './http.js';
import { aleatorio, sha256 } from './segredos.js';
import type { Contexto, Sessao } from './tipos.js';

const COOKIE = '__Host-tita';
const DIA = 86_400_000;
const VALIDADE = 365 * DIA;
const RENOVAR_APOS = DIA;

const cookie = (valor: string, segundos: number): string =>
  `${COOKIE}=${valor}; Path=/; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Strict`;

export const COOKIE_VAZIO = cookie('', 0);

function tokenDoPedido(pedido: Request): string | null {
  const par = (pedido.headers.get('Cookie') ?? '')
    .split(';')
    .map((parte) => parte.trim())
    .find((parte) => parte.startsWith(`${COOKIE}=`));
  const token = par?.slice(COOKIE.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? token : null;
}

/** Abre a sessão e devolve o Set-Cookie. A sessão que o navegador tinha antes é encerrada. */
export async function abrirSessao(
  { db, pedido, agora }: Contexto,
  contaId: string,
  aparelho: unknown,
): Promise<string> {
  const token = aleatorio();
  const anterior = tokenDoPedido(pedido);
  const nome =
    typeof aparelho === 'string' && aparelho.trim() ? aparelho.trim().slice(0, 60) : 'Aparelho';
  await db.batch([
    db
      .prepare('DELETE FROM sessoes WHERE token_hash = ?1 OR (conta_id = ?2 AND expira_em <= ?3)')
      .bind(anterior ? await sha256(anterior) : '', contaId, agora),
    db
      .prepare(
        `INSERT INTO sessoes (token_hash, id, conta_id, aparelho, criada_em, usada_em, expira_em)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)`,
      )
      .bind(await sha256(token), aleatorio(12), contaId, nome, agora, agora + VALIDADE),
  ]);
  return cookie(token, VALIDADE / 1000);
}

/**
 * Sessão do pedido. Cada dia de uso empurra a validade para mais um ano, então só cai quem passa
 * um ano sem abrir o app ou quem foi desconectado.
 */
export async function exigirSessao({
  db,
  pedido,
  agora,
}: Contexto): Promise<{ sessao: Sessao; renovar: string | null }> {
  const token = tokenDoPedido(pedido);
  const tokenHash = token ? await sha256(token) : '';
  const linha = token
    ? await db
        .prepare(
          `SELECT s.id, s.conta_id, s.usada_em, c.usuario
           FROM sessoes s JOIN contas c ON c.id = s.conta_id
           WHERE s.token_hash = ?1 AND s.expira_em > ?2`,
        )
        .bind(tokenHash, agora)
        .first<{ id: string; conta_id: string; usada_em: number; usuario: string }>()
    : null;
  if (!token || !linha) {
    throw new Falha(401, 'sem-sessao', 'Entre de novo na sua conta.', {
      'Set-Cookie': COOKIE_VAZIO,
    });
  }

  // O aparelho diz de quem são os dados que está mandando. Se outra aba trocou de conta, para aqui.
  const esperada = pedido.headers.get('X-Tita-Conta');
  if (esperada && esperada !== linha.conta_id) {
    throw new Falha(409, 'outra-conta', 'Este aparelho entrou em outra conta.');
  }

  let renovar: string | null = null;
  if (agora - linha.usada_em > RENOVAR_APOS) {
    await db
      .prepare('UPDATE sessoes SET usada_em = ?1, expira_em = ?2 WHERE token_hash = ?3')
      .bind(agora, agora + VALIDADE, tokenHash)
      .run();
    renovar = cookie(token, VALIDADE / 1000);
  }
  return {
    sessao: { id: linha.id, tokenHash, contaId: linha.conta_id, usuario: linha.usuario },
    renovar,
  };
}
