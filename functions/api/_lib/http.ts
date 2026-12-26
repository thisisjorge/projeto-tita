/** Erro com resposta pronta. A mensagem aparece na tela, então é escrita para gente. */
export class Falha extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensagem: string,
    readonly cabecalhos: Record<string, string> = {},
  ) {
    super(mensagem);
  }
}

export function responder(
  corpo: unknown,
  status = 200,
  cabecalhos: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...cabecalhos,
    },
  });
}

/**
 * Barra pedido vindo de outro site. O cabeçalho próprio obriga o navegador a pedir licença (CORS),
 * que nunca damos, e o Origin precisa ser o nosso em tudo que muda dado.
 */
export function conferirOrigem(pedido: Request): void {
  const origem = pedido.headers.get('Origin');
  const nossa = new URL(pedido.url).origin;
  const falta = pedido.method !== 'GET' && !origem;
  if (pedido.headers.get('X-Tita') !== '1' || falta || (origem && origem !== nossa)) {
    throw new Falha(403, 'origem', 'Este pedido não veio do Projeto Titã.');
  }
}

export async function lerCorpo(pedido: Request, maximo: number): Promise<Record<string, unknown>> {
  if (!pedido.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new Falha(415, 'formato', 'Formato inválido.');
  }
  const grande = new Falha(413, 'tamanho', 'O pedido é grande demais.');
  if (Number(pedido.headers.get('Content-Length') ?? 0) > maximo) throw grande;
  const corpo = await pedido.text();
  if (corpo.length > maximo) throw grande;
  try {
    const valor: unknown = JSON.parse(corpo);
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      return valor as Record<string, unknown>;
    }
  } catch {
    // Cai na recusa abaixo.
  }
  throw new Falha(400, 'formato', 'Formato inválido.');
}
