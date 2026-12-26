import { Falha } from './http.js';
import { sha256 } from './segredos.js';
import type { Contexto } from './tipos.js';

export interface Limite {
  readonly chave: string;
  readonly maximo: number;
  readonly minutos: number;
}

/** O IP entra como hash. Em IPv6 vale a rede /64, que é o que uma casa ou celular recebe. */
export async function chaveDoIp(pedido: Request): Promise<string> {
  const ip = pedido.headers.get('CF-Connecting-IP') ?? 'local';
  const rede = ip.includes(':') ? redeIpv6(ip) : ip;
  return (await sha256(`ip|${rede}`)).slice(0, 32);
}

function redeIpv6(ip: string): string {
  const [antes = '', depois] = ip.split('::');
  const inicio = antes.split(':').filter(Boolean);
  const fim = depois?.split(':').filter(Boolean) ?? [];
  const zeros =
    depois === undefined ? [] : Array(Math.max(0, 8 - inicio.length - fim.length)).fill('0');
  return [...inicio, ...zeros, ...fim].slice(0, 4).join(':');
}

/**
 * Conta a tentativa antes de conferir a senha, numa gravação atômica, para pedidos simultâneos não
 * passarem juntos. Quem já estourou é barrado só com leitura, sem gastar a cota de gravação do D1.
 */
export async function gastarTentativa(
  { db, agora }: Contexto,
  limites: readonly Limite[],
): Promise<void> {
  const barrar = (ate: number): never => {
    const segundos = Math.max(1, Math.ceil((ate - agora) / 1000));
    throw new Falha(
      429,
      'muitas-tentativas',
      `Muitas tentativas. Espere ${Math.ceil(segundos / 60)} min e tente de novo.`,
      { 'Retry-After': String(segundos) },
    );
  };
  type Linha = { chave: string; contagem: number; janela_ate: number };
  const maximoDe = new Map(limites.map(({ chave, maximo }) => [chave, maximo]));

  const { results: atuais } = await db
    .prepare(
      `SELECT chave, contagem, janela_ate FROM tentativas
       WHERE chave IN (SELECT value FROM json_each(?1)) AND janela_ate > ?2`,
    )
    .bind(JSON.stringify([...maximoDe.keys()]), agora)
    .all<Linha>();
  for (const linha of atuais) {
    if (linha.contagem >= maximoDe.get(linha.chave)!) barrar(linha.janela_ate);
  }

  const gravadas = await db.batch<Linha>(
    limites.map(({ chave, minutos }) =>
      db
        .prepare(
          `INSERT INTO tentativas (chave, contagem, janela_ate) VALUES (?1, 1, ?2)
           ON CONFLICT (chave) DO UPDATE SET
             contagem = CASE WHEN janela_ate <= ?3 THEN 1 ELSE contagem + 1 END,
             janela_ate = CASE WHEN janela_ate <= ?3 THEN ?2 ELSE janela_ate END
           RETURNING chave, contagem, janela_ate`,
        )
        .bind(chave, agora + minutos * 60_000, agora),
    ),
  );
  for (const linha of gravadas.flatMap(({ results }) => results)) {
    if (linha.contagem > maximoDe.get(linha.chave)!) barrar(linha.janela_ate);
  }
}

/** Acertou: devolve a tentativa e zera a contagem deste usuário neste endereço. */
export async function perdoarTentativa(
  { db, agora }: Contexto,
  limites: readonly Limite[],
  zerar: string,
): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM tentativas WHERE chave = ?1 OR janela_ate <= ?2').bind(zerar, agora),
    db
      .prepare(
        `UPDATE tentativas SET contagem = MAX(0, contagem - 1)
         WHERE chave IN (SELECT value FROM json_each(?1))`,
      )
      .bind(JSON.stringify(limites.map(({ chave }) => chave))),
  ]);
}
