/**
 * Contas, sincronização e constância: tudo que as telas precisam. Exemplos em docs/CONTAS.md.
 *
 * As funções que falam com o servidor rejeitam com `ErroDaConta`, cuja `message` já serve para
 * mostrar na tela. `sincronizar` nunca rejeita.
 */
import { ServicoDeContas, type EstadoDaConta } from './servico.js';

let servico: ServicoDeContas | null = null;
const usar = (): ServicoDeContas => (servico ??= new ServicoDeContas());

export const iniciarSync = (): (() => void) => usar().iniciar();

export const estadoDaConta = (): EstadoDaConta => usar().estado();
/** Chama `ouvinte` a cada mudança e devolve a função que cancela. */
export const assinarConta = (ouvinte: (estado: EstadoDaConta) => void) => usar().assinar(ouvinte);

/** Código de um link de convite (`#convite=...`) aberto agora, ou `null`. */
export const codigoDoConvite = (endereco = window.location.hash): string | null =>
  new URLSearchParams(endereco.replace(/^#/, '')).get('convite');
export const verConvite: ServicoDeContas['verConvite'] = (codigo) => usar().verConvite(codigo);
export const aceitarConvite: ServicoDeContas['aceitarConvite'] = async (dados) => {
  const conta = await usar().aceitarConvite(dados);
  // O código já foi gasto. Tira do endereço para não ir junto num compartilhamento.
  if (codigoDoConvite()) window.history.replaceState(window.history.state, '', location.pathname);
  return conta;
};

export const dadosSemConta: ServicoDeContas['dadosSemConta'] = () => usar().dadosSemConta();
export const entrar: ServicoDeContas['entrar'] = (dados) => usar().entrar(dados);
export const sair: ServicoDeContas['sair'] = (opcoes) => usar().sair(opcoes);
export const trocarSenha: ServicoDeContas['trocarSenha'] = (atual, nova) =>
  usar().trocarSenha(atual, nova);
export const aparelhos: ServicoDeContas['aparelhos'] = () => usar().aparelhos();
export const desconectarAparelho: ServicoDeContas['desconectarAparelho'] = (id) =>
  usar().desconectarAparelho(id);

export const sincronizar = (): Promise<EstadoDaConta> => usar().sincronizar();

export const minhaConstancia: ServicoDeContas['minhaConstancia'] = (semanas) =>
  usar().minhaConstancia(semanas);
export const constanciaDoGrupo: ServicoDeContas['constanciaDoGrupo'] = () =>
  usar().constanciaDoGrupo();
export const definirDias: ServicoDeContas['definirDias'] = (dias) => usar().definirDias(dias);
export const compartilharConstancia: ServicoDeContas['compartilhar'] = (ativo) =>
  usar().compartilhar(ativo);

export const zoar: ServicoDeContas['zoar'] = (treino) => usar().zoar(treino);

export const convites: ServicoDeContas['convites'] = () => usar().convites();
export const convidar: ServicoDeContas['convidar'] = (dados) => usar().convidar(dados);
export const refazerConvite: ServicoDeContas['refazerConvite'] = (id) => usar().refazerConvite(id);
export const cancelarConvite: ServicoDeContas['cancelarConvite'] = (id) =>
  usar().cancelarConvite(id);
/** O código vai depois do `#`, que o navegador não manda para nenhum servidor. */
export const linkDoConvite = (codigo: string): string =>
  `${window.location.origin}/app#convite=${codigo}`;

export { ErroDaConta } from './api.js';
export { SENHA_MINIMA, problemaNaSenha, problemaNoUsuario } from './credencial.js';
export type { DadosDoAparelho, EstadoDaConta } from './servico.js';
export type {
  Aparelho,
  Conta,
  Convite,
  ConviteEnviado,
  ConviteNovo,
  PessoaDoGrupo,
} from './tipos.js';
export type { Constancia, DiaTreinado, SemanaDeTreino } from './constancia.js';
