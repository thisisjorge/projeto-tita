import { beforeEach, describe, expect, it } from 'vitest';
import { derivarChave, problemaNaSenha } from '../../src/sync/credencial.js';
import { LIMITES } from '../../src/sync/tipos.js';
import { chave, criarServidor, rotina, treino, type Servidor } from '../helpers/sync-servidor.js';

let servidor: Servidor;
beforeEach(() => {
  servidor = criarServidor();
});

async function conta(nome: string, opcoes: { grupo?: string; ip?: string } = {}) {
  const navegador = servidor.navegador(opcoes.ip);
  const codigo = servidor.convidar(nome, opcoes);
  const usuario = nome.toLowerCase();
  const { status, corpo } = await navegador.pedir('convite/aceitar', {
    codigo,
    usuario,
    chave: chave(`senha-${usuario}`),
    aparelho: 'Teste',
  });
  expect(status).toBe(201);
  return { ...navegador, codigo, usuario, id: corpo.conta.id as string };
}

const mudanca = (colecao: string, dados: { id: string } | null, extra = {}) => ({
  colecao,
  id: dados?.id ?? '',
  base: 0,
  editadoEm: servidor.agora,
  dados: dados && JSON.stringify(dados),
  ...extra,
});

describe('convites', () => {
  it('mostra o nome, cria a conta e não serve de novo', async () => {
    const codigo = servidor.convidar('Ana', { grupo: 'g' });
    const visitante = servidor.navegador();
    const visto = await visitante.pedir('convite/ver', { codigo });
    expect(visto.corpo.convite).toEqual({
      nome: 'Ana',
      tipo: 'entrada',
      usuario: null,
      grupo: 'Dupla',
    });
    const dados = { codigo, usuario: 'Ana', chave: chave('a') };
    const aceito = await visitante.pedir('convite/aceitar', dados);
    expect(aceito.status).toBe(201);
    expect(aceito.corpo.conta).toMatchObject({ nome: 'Ana', usuario: 'ana', compartilha: true });
    expect((await visitante.pedir('conta')).status).toBe(200);

    const outro = servidor.navegador();
    expect((await outro.pedir('convite/aceitar', { ...dados, usuario: 'eva' })).status).toBe(404);
    expect((await outro.pedir('convite/ver', { codigo })).status).toBe(404);
  });

  it('dois aceites ao mesmo tempo criam uma conta só', async () => {
    const codigo = servidor.convidar('Ana');
    const respostas = await Promise.all(
      ['ana', 'eva'].map((usuario) =>
        servidor.navegador().pedir('convite/aceitar', { codigo, usuario, chave: chave(usuario) }),
      ),
    );
    expect(respostas.map(({ status }) => status).sort()).toEqual([201, 404]);
  });

  it('expira, e usuário repetido não gasta o convite', async () => {
    await conta('Ana');
    const codigo = servidor.convidar('Bia');
    const visitante = servidor.navegador();
    const tentar = (usuario: string) =>
      visitante.pedir('convite/aceitar', { codigo, usuario, chave: chave('b') });
    expect((await tentar('ana')).corpo.erro).toBe('usuario-em-uso');
    expect((await tentar('bia')).status).toBe(201);

    const velho = servidor.convidar('Caio');
    servidor.agora += 2 * 86_400_000;
    expect((await visitante.pedir('convite/ver', { codigo: velho })).status).toBe(404);
  });

  it('recuperação troca a senha, mantém o usuário e derruba as sessões', async () => {
    const ana = await conta('Ana');
    const codigo = servidor.convidar('Ana', { tipo: 'recuperacao', conta: ana.id });
    const novo = servidor.navegador();
    expect((await novo.pedir('convite/ver', { codigo })).corpo.convite.usuario).toBe('ana');
    await novo.pedir('convite/aceitar', { codigo, usuario: 'outra', chave: chave('nova') });
    expect((await ana.pedir('conta')).status).toBe(401);
    const entrar = (senha: string) =>
      servidor.navegador().pedir('entrar', { usuario: 'ana', chave: chave(senha) });
    expect((await entrar('senha-ana')).status).toBe(401);
    expect((await entrar('nova')).status).toBe(200);
  });
});

describe('senha e sessão', () => {
  it('responde igual para senha errada e usuário que não existe', async () => {
    await conta('Ana');
    const tentar = async (usuario: string) => {
      const { status, corpo } = await servidor
        .navegador('198.51.100.1')
        .pedir('entrar', { usuario, chave: chave('errada') });
      return { status, corpo };
    };
    expect(await tentar('ana')).toEqual(await tentar('ninguem'));
    expect((await tentar('ana')).status).toBe(401);
  });

  it('barra força bruta, inclusive simultânea, e libera depois da janela', async () => {
    await conta('Ana');
    const atacante = servidor.navegador('198.51.100.1');
    const respostas = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        atacante.pedir('entrar', { usuario: 'ana', chave: chave(`palpite ${i}`) }),
      ),
    );
    expect(respostas.filter(({ status }) => status === 401)).toHaveLength(6);
    const certa = () => atacante.pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') });
    const barrada = await certa();
    expect(barrada.status).toBe(429);
    expect(Number(barrada.resposta.headers.get('Retry-After'))).toBeGreaterThan(0);
    // A dona, em outra rede, continua entrando.
    const casa = servidor.navegador('192.0.2.50');
    expect((await casa.pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') })).status).toBe(
      200,
    );
    servidor.agora += 16 * 60_000;
    expect((await certa()).status).toBe(200);
  });

  it('barra quem troca de endereço e quem troca de usuário', async () => {
    await conta('Ana');
    const tentar = (ip: string, usuario: string) =>
      servidor.navegador(ip).pedir('entrar', { usuario, chave: chave('errada') });
    const rotativo = [];
    for (let i = 0; i < 45; i++) rotativo.push((await tentar(`198.51.100.${i}`, 'ana')).status);
    expect(rotativo.filter((status) => status === 401)).toHaveLength(40);
    const varredura = [];
    for (let i = 0; i < 35; i++) varredura.push((await tentar('2001:db8::1', `user${i}`)).status);
    expect(varredura.filter((status) => status === 401)).toHaveLength(30);
    expect((await tentar('2001:db8:0:0:9::2', 'user99')).status).toBe(429);
  });

  it('guarda só hashes e usa cookie protegido', async () => {
    const ana = await conta('Ana');
    const token = ana.pote.cookie.split('=')[1]!;
    const banco = JSON.stringify(
      ['contas', 'convites', 'sessoes'].map((tabela) =>
        servidor.sqlite.prepare(`SELECT * FROM ${tabela}`).all(),
      ),
    );
    for (const segredo of [token, ana.codigo, chave('senha-ana')]) {
      expect(banco).not.toContain(segredo);
    }
    const { resposta } = await servidor
      .navegador()
      .pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') });
    expect(resposta.headers.get('Set-Cookie')).toMatch(
      /^__Host-tita=[0-9a-f]{64}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/,
    );
    expect(resposta.headers.get('Cache-Control')).toBe('no-store');
  });

  it('renova com o uso e cai depois de um ano parada', async () => {
    const ana = await conta('Ana');
    for (let mes = 0; mes < 15; mes++) {
      servidor.agora += 30 * 86_400_000;
      expect((await ana.pedir('conta')).status).toBe(200);
    }
    servidor.agora += 366 * 86_400_000;
    expect((await ana.pedir('conta')).status).toBe(401);
  });

  it('sai de um aparelho, de todos, e não mexe na sessão de outra conta', async () => {
    const ana = await conta('Ana');
    const bia = await conta('Bia');
    const celular = servidor.navegador();
    await celular.pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') });
    const { aparelhos } = (await ana.pedir('aparelhos')).corpo;
    expect(aparelhos).toHaveLength(2);
    const outro = aparelhos.find(({ atual }: { atual: boolean }) => !atual).id;

    await bia.pedir('sair', { aparelho: outro });
    expect((await celular.pedir('conta')).status).toBe(200);
    await ana.pedir('sair', { aparelho: outro });
    expect((await celular.pedir('conta')).status).toBe(401);
    expect((await ana.pedir('conta')).status).toBe(200);

    await celular.pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') });
    await ana.pedir('sair', { todos: true });
    expect((await celular.pedir('conta')).status).toBe(401);
    expect((await bia.pedir('conta')).status).toBe(200);
  });

  it('troca a senha com a atual e desconecta os outros aparelhos', async () => {
    const ana = await conta('Ana');
    const celular = servidor.navegador();
    await celular.pedir('entrar', { usuario: 'ana', chave: chave('senha-ana') });
    const trocar = (atual: string) =>
      ana.pedir('senha', { atual: chave(atual), nova: chave('outra') });
    expect((await trocar('errada')).corpo.erro).toBe('senha-atual');
    expect((await trocar('senha-ana')).status).toBe(200);
    expect((await ana.pedir('conta')).status).toBe(200);
    expect((await celular.pedir('conta')).status).toBe(401);
  });

  it('recusa outro site, pedido sem o cabeçalho próprio e sem banco', async () => {
    const ana = await conta('Ana');
    const sair = (cabecalhos: object) => ana.pedir('sair', {}, cabecalhos);
    expect((await sair({ Origin: 'https://malvado.test' })).status).toBe(403);
    expect((await sair({ 'X-Tita': '' })).status).toBe(403);
    expect((await sair({ 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await ana.pedir('conta')).status).toBe(200);
    expect((await ana.pedir('nada')).status).toBe(404);
  });

  it('deriva a chave no aparelho e avisa sobre senha fraca', async () => {
    const derivada = await derivarChave(' Ana ', 'cavalo bateria grampo');
    expect(derivada).toMatch(/^[0-9a-f]{64}$/);
    expect(await derivarChave('ana', 'cavalo bateria grampo')).toBe(derivada);
    expect(await derivarChave('bia', 'cavalo bateria grampo')).not.toBe(derivada);
    expect(problemaNaSenha('cavalo bateria grampo', 'ana')).toBeNull();
    for (const fraca of ['curta', 'aaaaaaaaaaaa', '1234567890', 'mariana2026']) {
      expect(problemaNaSenha(fraca, 'mariana')).not.toBeNull();
    }
  });
});

describe('dados', () => {
  it('uma conta não lê nem grava o que é da outra', async () => {
    const ana = await conta('Ana');
    const bia = await conta('Bia');
    await ana.pedir('sync', { cursor: 0, mudancas: [mudanca('treinos', treino('t1'))] });

    const lido = await bia.pedir('sync', { cursor: 0, mudancas: [] });
    expect(lido.corpo.novidades).toEqual([]);
    // Mesmo id, tentando apagar e sobrescrever: só mexe na própria conta.
    await bia.pedir('sync', {
      cursor: 0,
      mudancas: [mudanca('treinos', null, { id: 't1', base: 1 })],
    });
    await bia.pedir('sync', {
      cursor: 0,
      mudancas: [mudanca('treinos', treino('t1', undefined, { title: 'Invasão' }), { base: 1 })],
      conta: ana.id,
      contaId: ana.id,
    });
    const daAna = (await ana.pedir('sync', { cursor: 0, mudancas: [] })).corpo.novidades;
    expect(daAna).toHaveLength(1);
    expect(JSON.parse(daAna[0].dados).title).toBe('Ombro');
    // Cabeçalho apontando para outra conta é recusado, nunca obedecido.
    const trocado = await bia.pedir(
      'sync',
      { cursor: 0, mudancas: [] },
      { 'X-Tita-Conta': ana.id },
    );
    expect(trocado.status).toBe(409);
    expect((await servidor.navegador().pedir('sync', { cursor: 0, mudancas: [] })).status).toBe(
      401,
    );
  });

  it('confere formato e tamanho', async () => {
    const ana = await conta('Ana');
    const enviar = async (...mudancas: object[]) => ana.pedir('sync', { cursor: 0, mudancas });
    const recusadas = await enviar(
      mudanca('treinos', treino('a', undefined, { startedAt: 'ontem' })),
      mudanca('treinos', treino('b'), { id: 'outro' }),
      mudanca('rotinas', rotina('c', 'FERIADO')),
      mudanca('exercicios', { ...rotina('d', 'SEXTA'), source: 'system' } as { id: string }),
      mudanca('ajustes', { id: 'x', key: 'chave_da_ia', value: 'sk-123' } as { id: string }, {
        id: 'chave_da_ia',
      }),
      mudanca('treinos', treino('e', undefined, { notes: 'x'.repeat(200_001) })),
      { ...mudanca('treinos', treino('f')), dados: '{' },
    );
    expect(recusadas.corpo.resultados.map(({ tipo }: { tipo: string }) => tipo)).toEqual(
      Array(7).fill('recusada'),
    );
    expect((await enviar(mudanca('segredos', { id: 'x' }))).status).toBe(400);
    expect((await enviar(mudanca('treinos', treino('g'), { base: -1 }))).status).toBe(400);
    expect(
      (await enviar(...Array(LIMITES.mudancasPorLote + 1).fill(mudanca('treinos', treino('h')))))
        .status,
    ).toBe(400);
    expect(
      (await ana.pedir('sync', { cursor: 0, mudancas: [], lixo: 'x'.repeat(700_001) })).status,
    ).toBe(413);
    expect((await ana.pedir('sync', { cursor: 0, mudancas: [] })).corpo.novidades).toEqual([]);
  });

  it('pagina as novidades sem pular nem repetir', async () => {
    const ana = await conta('Ana');
    for (let lote = 0; lote < 4; lote++) {
      await ana.pedir('sync', {
        cursor: 0,
        mudancas: Array.from({ length: LIMITES.mudancasPorLote }, (_, i) =>
          mudanca('treinos', treino(`t${lote * LIMITES.mudancasPorLote + i}`)),
        ),
      });
    }
    const vistos: string[] = [];
    let cursor = 0;
    let mais = true;
    while (mais) {
      const { corpo } = await ana.pedir('sync', { cursor, mudancas: [] });
      vistos.push(...corpo.novidades.map(({ id }: { id: string }) => id));
      ({ cursor, mais } = corpo);
    }
    expect(vistos).toHaveLength(100);
    expect(new Set(vistos).size).toBe(100);
  });
});

describe('grupo', () => {
  it('mostra só a constância e respeita quem desliga', async () => {
    const ana = await conta('Ana', { grupo: 'g' });
    const bia = await conta('Bia', { grupo: 'g' });
    const caio = await conta('Caio');
    await ana.pedir('sync', {
      cursor: 0,
      mudancas: [
        mudanca('treinos', treino('t1')),
        mudanca('rotinas', rotina('r1', 'SEGUNDA', { notes: 'segredo' })),
        mudanca('medidas', {
          id: 'm1',
          metric: 'WEIGHT',
          value: 81.3,
          unit: 'kg',
          capturedAt: '2026-06-08T10:00:00Z',
        } as { id: string }),
      ],
    });
    const { corpo } = await bia.pedir('constancia');
    expect(corpo.pessoas).toHaveLength(1);
    const [vista] = corpo.pessoas;
    expect(Object.keys(vista).sort()).toEqual(['compartilha', 'constancia', 'nome']);
    expect(vista.constancia.dias).toEqual([
      { data: '2026-06-08', rotina: 'Ombro', minutos: 60, planejado: true },
    ]);
    const texto = JSON.stringify(corpo);
    for (const segredo of ['87.5', '700', '81.3', 'íntima', 'segredo', 'Desenvolvimento', ana.id]) {
      expect(texto).not.toContain(segredo);
    }
    expect((await caio.pedir('constancia')).corpo.pessoas).toEqual([]);

    await ana.pedir('compartilhar', { ativo: false });
    expect((await bia.pedir('constancia')).corpo.pessoas).toEqual([
      { nome: 'Ana', compartilha: false, constancia: null },
    ]);
  });
});
