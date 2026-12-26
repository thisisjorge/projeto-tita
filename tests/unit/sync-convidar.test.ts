import { beforeEach, describe, expect, it } from 'vitest';
import { chave, criarServidor, rotina, treino, type Servidor } from '../helpers/sync-servidor.js';

let servidor: Servidor;
beforeEach(() => {
  servidor = criarServidor();
});

async function conta(nome: string, podeConvidar = false) {
  const navegador = servidor.navegador();
  const usuario = nome.toLowerCase();
  const { corpo } = await navegador.pedir('convite/aceitar', {
    codigo: servidor.convidar(nome, { grupo: 'g' }),
    usuario,
    chave: chave(usuario),
  });
  if (podeConvidar) {
    servidor.sqlite.prepare('UPDATE contas SET pode_convidar = 1 WHERE id = ?').run(corpo.conta.id);
  }
  return { ...navegador, id: corpo.conta.id as string };
}
type Pessoa = Awaited<ReturnType<typeof conta>>;

const guardar = (pessoa: Pessoa, itens: [string, { id: string }][]) =>
  pessoa.pedir('sync', {
    cursor: 0,
    mudancas: itens.map(([colecao, dados]) => ({
      colecao,
      id: dados.id,
      base: 0,
      editadoEm: servidor.agora,
      dados: JSON.stringify(dados),
    })),
  });

async function aceitar(codigo: string, usuario: string) {
  const navegador = servidor.navegador();
  const resposta = await navegador.pedir('convite/aceitar', {
    codigo,
    usuario,
    chave: chave(usuario),
  });
  return { ...navegador, ...resposta };
}

describe('convidar pelo app', () => {
  it('só quem tem permissão convida, vê, refaz ou cancela', async () => {
    const bia = await conta('Bia');
    expect((await bia.pedir('conta')).corpo.conta.podeConvidar).toBe(false);
    expect((await bia.pedir('convites')).status).toBe(403);
    for (const rota of ['convites', 'convites/refazer', 'convites/cancelar']) {
      expect((await bia.pedir(rota, { nome: 'Leo', id: 'x' })).status).toBe(403);
      expect((await servidor.navegador().pedir(rota, { nome: 'Leo' })).status).toBe(401);
    }
  });

  it('leva o treino sem carga, sem histórico e sem o que foi apagado', async () => {
    const ana = await conta('Ana', true);
    const comCarga = rotina('r1', 'SEGUNDA', {
      exercises: [
        {
          id: 'e1',
          exerciseId: 'x',
          order: 0,
          sets: [{ id: 's1', type: 'DROP_SET', targetLoad: 87.5, targetReps: 8, loadFactor: 0.5 }],
        },
      ],
    });
    await guardar(ana, [
      ['rotinas', comCarga],
      ['treinos', treino('t1')],
      ['rotinas', rotina('r2', 'TERÇA')],
    ]);
    await ana.pedir('sync', {
      cursor: 0,
      mudancas: [{ colecao: 'rotinas', id: 'r2', base: 3, editadoEm: servidor.agora, dados: null }],
    });
    const { status, corpo } = await ana.pedir('convites', {
      nome: '  Leo   Lima ',
      comTreino: true,
    });
    expect(status).toBe(201);
    expect(corpo.convite.nome).toBe('Leo Lima');

    const leo = await aceitar(corpo.convite.codigo, 'leo');
    expect(leo.corpo.conta).toMatchObject({ nome: 'Leo Lima', grupo: null, podeConvidar: false });
    const { novidades } = (await leo.pedir('sync', { cursor: 0, mudancas: [] })).corpo;
    expect(
      novidades.map(({ colecao, id }: { colecao: string; id: string }) => [colecao, id]),
    ).toEqual([['rotinas', 'r1']]);
    expect(novidades[0].dados).not.toContain('87.5');
    expect(JSON.parse(novidades[0].dados).exercises[0].sets[0]).toMatchObject({
      targetReps: 8,
      loadFactor: 0.5,
    });
    expect((await ana.pedir('convites')).corpo.convites).toEqual([
      { id: corpo.convite.id, nome: 'Leo Lima', situacao: 'entrou' },
    ]);
  });

  it('entra no grupo só quando pedido', async () => {
    const ana = await conta('Ana', true);
    const { corpo } = await ana.pedir('convites', { nome: 'Leo', noGrupo: true });
    const leo = await aceitar(corpo.convite.codigo, 'leo');
    expect(leo.corpo.conta.grupo).toBe('Dupla');
    expect((await leo.pedir('sync', { cursor: 0, mudancas: [] })).corpo.novidades).toEqual([]);
  });

  it('refazer mata o link antigo, e cancelar apaga tudo', async () => {
    const ana = await conta('Ana', true);
    await guardar(ana, [['rotinas', rotina('r1', 'SEGUNDA')]]);
    const primeiro = (await ana.pedir('convites', { nome: 'Leo', comTreino: true })).corpo.convite;
    servidor.agora += 15 * 86_400_000;
    expect((await ana.pedir('convites')).corpo.convites[0].situacao).toBe('vencido');
    const segundo = (await ana.pedir('convites/refazer', { id: primeiro.id })).corpo.convite;
    expect((await aceitar(primeiro.codigo, 'leo')).status).toBe(404);
    expect((await ana.pedir('convites/cancelar', { id: primeiro.id })).status).toBe(200);
    expect((await aceitar(segundo.codigo, 'leo')).status).toBe(404);
    const sobra = servidor.sqlite
      .prepare('SELECT count(*) AS n FROM registros WHERE conta_id = ?')
      .get(primeiro.id);
    expect(sobra).toEqual({ n: 0 });
  });

  it('não mexe em conta que já entrou nem em convite de outra pessoa', async () => {
    const ana = await conta('Ana', true);
    const eva = await conta('Eva', true);
    const { convite } = (await ana.pedir('convites', { nome: 'Leo' })).corpo;
    expect((await eva.pedir('convites')).corpo.convites).toEqual([]);
    expect((await eva.pedir('convites/refazer', { id: convite.id })).status).toBe(404);
    expect((await eva.pedir('convites/cancelar', { id: convite.id })).status).toBe(404);
    const leo = await aceitar(convite.codigo, 'leo');
    expect((await ana.pedir('convites/refazer', { id: convite.id })).status).toBe(404);
    expect((await ana.pedir('convites/cancelar', { id: convite.id })).status).toBe(404);
    expect((await leo.pedir('conta')).status).toBe(200);
  });

  it('recusa nome vazio e freia quem cria demais', async () => {
    const ana = await conta('Ana', true);
    expect((await ana.pedir('convites', { nome: '   ' })).status).toBe(400);
    for (let i = 0; i < 20; i++) {
      expect((await ana.pedir('convites', { nome: `P${i}` })).status).toBe(201);
    }
    expect((await ana.pedir('convites', { nome: 'Mais um' })).status).toBe(429);
  });
});
