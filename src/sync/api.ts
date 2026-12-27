import type {
  Aparelho,
  Conta,
  Convite,
  ConviteEnviado,
  ConviteNovo,
  PedidoSync,
  PessoaDoGrupo,
  RespostaSync,
  ResumoDoTreino,
} from './tipos.js';

/** Erro com mensagem pronta para a tela. `codigo` é 'sem-rede' quando nem chegou ao servidor. */
export class ErroDaConta extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDaConta';
  }
}

const semRede = (): ErroDaConta =>
  new ErroDaConta('sem-rede', 'Sem conexão com o servidor. Tente de novo quando tiver internet.');

export interface PedidoDeConvite {
  nome: string;
  comTreino: boolean;
  noGrupo: boolean;
}

export interface Api {
  verConvite(codigo: string): Promise<Convite>;
  aceitarConvite(dados: {
    codigo: string;
    usuario: string;
    chave: string;
    compartilhar?: boolean;
    aparelho: string;
  }): Promise<Conta>;
  entrar(dados: { usuario: string; chave: string; aparelho: string }): Promise<Conta>;
  conta(contaId: string): Promise<Conta>;
  sair(dados: { todos?: boolean; aparelho?: string }): Promise<{ saiuDaqui: boolean }>;
  aparelhos(contaId: string): Promise<Aparelho[]>;
  trocarSenha(contaId: string, dados: { atual: string; nova: string }): Promise<void>;
  sincronizar(contaId: string, pedido: PedidoSync): Promise<RespostaSync>;
  constanciaDoGrupo(contaId: string): Promise<PessoaDoGrupo[]>;
  compartilhar(contaId: string, ativo: boolean): Promise<Conta>;
  zoar(contaId: string, treino: ResumoDoTreino): Promise<string>;
  convites(contaId: string): Promise<ConviteEnviado[]>;
  convidar(contaId: string, dados: PedidoDeConvite): Promise<ConviteNovo>;
  refazerConvite(contaId: string, id: string): Promise<ConviteNovo>;
  cancelarConvite(contaId: string, id: string): Promise<void>;
}

export function criarApi(buscar: typeof fetch = (...pedido) => fetch(...pedido)): Api {
  async function chamar<T>(caminho: string, corpo?: unknown, contaId?: string): Promise<T> {
    let resposta: Response;
    try {
      resposta = await buscar(`/api/${caminho}`, {
        method: corpo === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
        headers: {
          'X-Tita': '1',
          ...(contaId ? { 'X-Tita-Conta': contaId } : {}),
          ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      });
    } catch {
      throw semRede();
    }
    // Sem o servidor por trás (app nativo, portal de Wi-Fi), vem HTML com status 200.
    if (!resposta.headers.get('Content-Type')?.includes('application/json')) throw semRede();
    const dados = (await resposta.json().catch(() => {
      throw semRede();
    })) as T & { erro?: string; mensagem?: string };
    if (!resposta.ok) {
      throw new ErroDaConta(dados.erro ?? 'interno', dados.mensagem ?? 'O servidor falhou.');
    }
    return dados;
  }

  return {
    verConvite: async (codigo) =>
      (await chamar<{ convite: Convite }>('convite/ver', { codigo })).convite,
    aceitarConvite: async (dados) =>
      (await chamar<{ conta: Conta }>('convite/aceitar', dados)).conta,
    entrar: async (dados) => (await chamar<{ conta: Conta }>('entrar', dados)).conta,
    conta: async (contaId) => (await chamar<{ conta: Conta }>('conta', undefined, contaId)).conta,
    sair: (dados) => chamar('sair', dados),
    aparelhos: async (contaId) =>
      (await chamar<{ aparelhos: Aparelho[] }>('aparelhos', undefined, contaId)).aparelhos,
    trocarSenha: async (contaId, dados) => {
      await chamar('senha', dados, contaId);
    },
    sincronizar: (contaId, pedido) => chamar('sync', pedido, contaId),
    constanciaDoGrupo: async (contaId) =>
      (await chamar<{ pessoas: PessoaDoGrupo[] }>('constancia', undefined, contaId)).pessoas,
    compartilhar: async (contaId, ativo) =>
      (await chamar<{ conta: Conta }>('compartilhar', { ativo }, contaId)).conta,
    zoar: async (contaId, treino) =>
      (await chamar<{ zoeira: string }>('zoeira', treino, contaId)).zoeira,
    convites: async (contaId) =>
      (await chamar<{ convites: ConviteEnviado[] }>('convites', undefined, contaId)).convites,
    convidar: async (contaId, dados) =>
      (await chamar<{ convite: ConviteNovo }>('convites', dados, contaId)).convite,
    refazerConvite: async (contaId, id) =>
      (await chamar<{ convite: ConviteNovo }>('convites/refazer', { id }, contaId)).convite,
    cancelarConvite: async (contaId, id) => {
      await chamar('convites/cancelar', { id }, contaId);
    },
  };
}
