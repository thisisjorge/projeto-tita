import {
  aceitarConvite,
  buscarConta,
  entrar,
  listarAparelhos,
  sair,
  trocarSenha,
  verConvite,
} from './contas.js';
import { cancelarConvite, convidar, listarConvites, refazerConvite } from './convidar.js';
import { compartilhar, constanciaDoGrupo } from './constancia.js';
import { Falha, conferirOrigem, lerCorpo, responder } from './http.js';
import { COOKIE_VAZIO, exigirSessao } from './sessao.js';
import { sincronizar } from './sincronizar.js';
import type { Ambiente, Contexto, Sessao } from './tipos.js';
import { zoar } from './zoeira.js';

type Corpo = Record<string, unknown>;
type Rota =
  | { publica: true; atender: (contexto: Contexto, corpo: Corpo) => Promise<Response> }
  | {
      publica?: false;
      maximo?: number;
      atender: (contexto: Contexto, sessao: Sessao, corpo: Corpo) => Promise<Response>;
    };

const PEQUENO = 4_000;
/** O JSON dos registros viaja dentro de JSON, e as aspas escapadas engordam o pedido. */
const LOTE = 450_000;

const ROTAS: Record<string, Rota> = {
  'POST /api/convite/ver': {
    publica: true,
    atender: async (contexto, corpo) => responder({ convite: await verConvite(contexto, corpo) }),
  },
  'POST /api/convite/aceitar': {
    publica: true,
    atender: async (contexto, corpo) => {
      const { conta, cookie } = await aceitarConvite(contexto, corpo);
      return responder({ conta }, 201, { 'Set-Cookie': cookie });
    },
  },
  'POST /api/entrar': {
    publica: true,
    atender: async (contexto, corpo) => {
      const { conta, cookie } = await entrar(contexto, corpo);
      return responder({ conta }, 200, { 'Set-Cookie': cookie });
    },
  },
  'GET /api/conta': {
    atender: async (contexto, sessao) =>
      responder({ conta: await buscarConta(contexto, sessao.contaId) }),
  },
  'POST /api/sair': {
    atender: async (contexto, sessao, corpo) => {
      const saiuDaqui = await sair(contexto, sessao, corpo);
      return responder({ saiuDaqui }, 200, saiuDaqui ? { 'Set-Cookie': COOKIE_VAZIO } : {});
    },
  },
  'GET /api/aparelhos': {
    atender: async (contexto, sessao) =>
      responder({ aparelhos: await listarAparelhos(contexto, sessao) }),
  },
  'POST /api/senha': {
    atender: async (contexto, sessao, corpo) => {
      await trocarSenha(contexto, sessao, corpo);
      return responder({ ok: true });
    },
  },
  'POST /api/sync': {
    maximo: LOTE,
    atender: async (contexto, sessao, corpo) =>
      responder(await sincronizar(contexto, sessao.contaId, corpo)),
  },
  'GET /api/convites': {
    atender: async (contexto, sessao) =>
      responder({ convites: await listarConvites(contexto, sessao) }),
  },
  'POST /api/convites': {
    atender: async (contexto, sessao, corpo) =>
      responder({ convite: await convidar(contexto, sessao, corpo) }, 201),
  },
  'POST /api/convites/refazer': {
    atender: async (contexto, sessao, corpo) =>
      responder({ convite: await refazerConvite(contexto, sessao, corpo) }),
  },
  'POST /api/convites/cancelar': {
    atender: async (contexto, sessao, corpo) => {
      await cancelarConvite(contexto, sessao, corpo);
      return responder({ ok: true });
    },
  },
  'GET /api/constancia': {
    atender: async (contexto, sessao) =>
      responder({ pessoas: await constanciaDoGrupo(contexto, sessao) }),
  },
  'POST /api/zoeira': {
    atender: async (contexto, sessao, corpo) =>
      responder({ zoeira: await zoar(contexto, sessao, corpo) }),
  },
  'POST /api/compartilhar': {
    atender: async (contexto, sessao, corpo) => {
      if (typeof corpo.ativo !== 'boolean') throw new Falha(400, 'formato', 'Formato inválido.');
      await compartilhar(contexto, sessao, corpo.ativo);
      return responder({ conta: await buscarConta(contexto, sessao.contaId) });
    },
  },
};

export async function atender(
  pedido: Request,
  ambiente: Ambiente,
  agora = Date.now(),
): Promise<Response> {
  try {
    const rota = ROTAS[`${pedido.method} ${new URL(pedido.url).pathname}`];
    if (!rota) throw new Falha(404, 'rota', 'Não encontrado.');
    conferirOrigem(pedido);
    if (!ambiente.DB) throw new Falha(503, 'sem-banco', 'As contas ainda não estão ligadas.');
    const contexto: Contexto = { pedido, db: ambiente.DB, ia: ambiente.AI, agora };
    if (rota.publica) return await rota.atender(contexto, await lerCorpo(pedido, PEQUENO));

    const { sessao, renovar } = await exigirSessao(contexto);
    const corpo = pedido.method === 'GET' ? {} : await lerCorpo(pedido, rota.maximo ?? PEQUENO);
    const resposta = await rota.atender(contexto, sessao, corpo);
    if (renovar && !resposta.headers.has('Set-Cookie')) resposta.headers.set('Set-Cookie', renovar);
    return resposta;
  } catch (erro) {
    if (erro instanceof Falha) {
      return responder({ erro: erro.codigo, mensagem: erro.message }, erro.status, erro.cabecalhos);
    }
    // Sem corpo do pedido nem dados da pessoa no registro.
    console.error('[api]', erro instanceof Error ? erro.message : 'erro desconhecido');
    return responder(
      { erro: 'interno', mensagem: 'O servidor falhou. Seus dados continuam no aparelho.' },
      500,
    );
  }
}
