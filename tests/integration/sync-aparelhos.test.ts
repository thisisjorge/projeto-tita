import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeImport } from '../../src/backup/index.js';
import type { DatabaseStoreName } from '../../src/repositories/interfaces/database.interface.js';
import { criarApi } from '../../src/sync/api.js';
import { bancoAtivo, lerRegistro } from '../../src/sync/aparelho.js';
import { aoGravar, criarBancoDoApp } from '../../src/sync/banco.js';
import { ServicoDeContas } from '../../src/sync/servico.js';
import { criarServidor, rotina, treino, type Servidor } from '../helpers/sync-servidor.js';

let servidor: Servidor;
beforeEach(() => {
  // As tentativas automáticas ficam paradas: cada teste sincroniza quando quer.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  servidor = criarServidor();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const SENHA = 'cavalo bateria grampo';
type Item = Record<string, unknown>;

/** Um aparelho com localStorage, IndexedDB e cookie próprios. Trocar de banco recarrega o app. */
function criarAparelho() {
  const guardado = new Map<string, string>();
  const localStorage = {
    getItem: (chave: string) => guardado.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void guardado.set(chave, valor),
  };
  const fabrica = new IDBFactory();
  const navegador = servidor.navegador();
  let recargas = 0;
  const abrir = () =>
    new ServicoDeContas({
      api: criarApi(navegador.buscar),
      fabrica,
      agora: () => servidor.agora,
      aoTrocarBanco: () => {
        recargas += 1;
        servico = abrir();
      },
    });
  const usar = () => vi.stubGlobal('localStorage', localStorage);
  usar();
  let servico = abrir();
  const comBanco = async <T>(acao: (db: ReturnType<typeof criarBancoDoApp>) => Promise<T>) => {
    usar();
    const db = criarBancoDoApp({ idbFactory: fabrica });
    try {
      return await acao(db);
    } finally {
      db.close();
    }
  };
  return {
    navegador,
    comBanco,
    get recargas() {
      return recargas;
    },
    get conta() {
      usar();
      return servico;
    },
    registro: () => (usar(), lerRegistro()),
    banco: () => (usar(), bancoAtivo()),
    gravar: (loja: DatabaseStoreName, ...itens: object[]) =>
      comBanco((db) =>
        db.transaction([loja], 'readwrite', async (tx) => {
          for (const item of itens) await tx.getStore(loja).put(item);
        }),
      ),
    apagar: (loja: DatabaseStoreName, id: string) =>
      comBanco((db) => db.transaction([loja], 'readwrite', (tx) => tx.getStore(loja).delete(id))),
    ler: (loja: DatabaseStoreName) =>
      comBanco((db) =>
        db.transaction([loja], 'readonly', (tx) => tx.getStore<Item>(loja).getAll()),
      ),
    async ids(loja: DatabaseStoreName) {
      return (await this.ler(loja)).map((item) => String(item.id ?? item.key)).sort();
    },
  };
}
type AparelhoDeTeste = ReturnType<typeof criarAparelho>;

const aceitar = (aparelho: AparelhoDeTeste, nome: string, grupo?: string) => {
  const codigo = servidor.convidar(nome, grupo ? { grupo } : {});
  return aparelho.conta.aceitarConvite({ codigo, usuario: nome, senha: SENHA });
};
const sincronizar = async (...aparelhos: AparelhoDeTeste[]) => {
  for (const aparelho of aparelhos) {
    const estado = await aparelho.conta.sincronizar();
    expect(estado.sincronizacao).toBe('em-dia');
  }
};

async function doisAparelhos() {
  const celular = criarAparelho();
  await aceitar(celular, 'ana');
  const tablet = criarAparelho();
  await tablet.conta.entrar({ usuario: 'Ana', senha: SENHA });
  await sincronizar(celular, tablet);
  return { celular, tablet };
}

describe('sincronização entre aparelhos', () => {
  it('primeira entrada junta o que cada aparelho já tinha', async () => {
    const celular = criarAparelho();
    await celular.gravar('workoutSnapshots', treino('c1'));
    await celular.gravar('metadata', { key: 'favorite_exercise_ids', value: ['a'], updatedAt: '' });
    expect(await celular.conta.dadosSemConta()).toMatchObject({ treinos: 1, ajustes: 1 });
    await aceitar(celular, 'ana');
    await sincronizar(celular);

    const tablet = criarAparelho();
    await tablet.gravar('workoutSnapshots', treino('t1'));
    await tablet.gravar('routines', rotina('r1', 'SEGUNDA'));
    await tablet.gravar('metadata', { key: 'favorite_exercise_ids', value: ['b'], updatedAt: '' });
    await tablet.conta.entrar({ usuario: 'ana', senha: SENHA });
    expect(tablet.recargas).toBe(0);
    await sincronizar(tablet, celular);

    for (const aparelho of [celular, tablet]) {
      expect(await aparelho.ids('workoutSnapshots')).toEqual(['c1', 't1']);
      expect(await aparelho.ids('routines')).toEqual(['r1']);
      const favoritos = (await aparelho.ler('metadata')).find(
        ({ key }) => key === 'favorite_exercise_ids',
      );
      expect([...(favoritos!.value as string[])].sort()).toEqual(['a', 'b']);
    }
  });

  it('treino feito sem rede fica na fila e chega depois', async () => {
    const { celular, tablet } = await doisAparelhos();
    servidor.online = false;
    await celular.gravar('workoutSnapshots', treino('t1'));
    const parado = await celular.conta.sincronizar();
    expect(parado).toMatchObject({ sincronizacao: 'sem-rede', pendentes: 1 });
    servidor.online = true;
    await sincronizar(celular, tablet);
    expect(celular.conta.estado().pendentes).toBe(0);
    expect(await tablet.ids('workoutSnapshots')).toEqual(['t1']);
    expect(tablet.conta.estado().versaoDados).toBeGreaterThan(0);
  });

  it('resposta perdida no caminho não duplica nem perde', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar('workoutSnapshots', treino('t1'));
    const original = servidor.chamar;
    servidor.chamar = async (pedido) => {
      await original(pedido);
      throw new TypeError('caiu');
    };
    expect((await celular.conta.sincronizar()).sincronizacao).toBe('sem-rede');
    servidor.chamar = original;
    await sincronizar(celular, tablet);
    expect(await tablet.ids('workoutSnapshots')).toEqual(['t1']);
  });

  it('edição e exclusão propagam', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar('routines', rotina('r1', 'SEGUNDA'), rotina('r2', 'TERÇA'));
    await celular.gravar('workoutSnapshots', treino('t1'));
    await sincronizar(celular, tablet);
    await tablet.gravar('routines', rotina('r1', 'QUARTA', { name: 'Costas' }));
    await tablet.apagar('routines', 'r2');
    await tablet.apagar('workoutSnapshots', 't1');
    await sincronizar(tablet, celular);
    expect(await celular.ler('routines')).toMatchObject([{ id: 'r1', name: 'Costas' }]);
    expect(await celular.ids('workoutSnapshots')).toEqual([]);
  });

  it('em conflito vale a edição mais recente da rotina', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar('routines', rotina('r1', 'SEGUNDA'));
    await sincronizar(celular, tablet);
    const versao = (name: string, hora: string) =>
      rotina('r1', 'SEGUNDA', { name, updatedAt: `2026-06-09T${hora}:00:00.000Z` });
    await celular.gravar('routines', versao('mais nova', '12'));
    await tablet.gravar('routines', versao('mais velha', '11'));
    await sincronizar(celular, tablet, celular);
    for (const aparelho of [celular, tablet]) {
      expect(await aparelho.ler('routines')).toMatchObject([{ name: 'mais nova' }]);
    }
  });

  it('conflito nunca apaga treino concluído', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar('workoutSnapshots', treino('t1'), treino('t2'));
    await sincronizar(celular, tablet);
    const corrigido = (id: string) => treino(id, undefined, { revision: 2, title: 'Corrigido' });
    // t1: corrige primeiro, apaga depois. t2: apaga primeiro, corrige depois.
    await celular.gravar('workoutSnapshots', corrigido('t1'));
    await celular.apagar('workoutSnapshots', 't2');
    await tablet.apagar('workoutSnapshots', 't1');
    await tablet.gravar('workoutSnapshots', corrigido('t2'));
    servidor.agora += 60_000;
    await sincronizar(celular, tablet, celular);
    for (const aparelho of [celular, tablet]) {
      expect(await aparelho.ler('workoutSnapshots')).toMatchObject([
        { id: 't1', title: 'Corrigido' },
        { id: 't2', title: 'Corrigido' },
      ]);
    }
  });

  it('banco recriado no aparelho não apaga a conta', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar('workoutSnapshots', treino('t1'));
    await sincronizar(celular, tablet);
    await celular.comBanco((db) =>
      executeImport(
        db,
        {
          manifest: {
            format: 'tita-backup-v1',
            schemaVersion: 1,
            exportedAt: '',
            categories: ['workoutSnapshots', 'metadata'],
            counts: {},
            checksum: '',
          },
          records: { workoutSnapshots: [], metadata: [] },
        },
        { mode: 'replace_selected' },
      ),
    );
    expect(await celular.ids('workoutSnapshots')).toEqual([]);
    await sincronizar(celular, tablet);
    expect(await celular.ids('workoutSnapshots')).toEqual(['t1']);
    expect(await tablet.ids('workoutSnapshots')).toEqual(['t1']);
  });

  it('só manda o que é da pessoa e não trava com registro recusado', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.gravar(
      'exercises',
      { ...rotina('sistema', 'SEXTA'), source: 'system' },
      { ...rotina('meu', 'SEXTA'), source: 'custom' },
    );
    await celular.gravar(
      'metadata',
      { key: 'active_rest_timer', value: 1 },
      { key: 'openai_api_key', value: 'sk-inventada' },
    );
    await celular.gravar('activeWorkouts', { id: 'w', status: 'IN_PROGRESS' });
    await celular.gravar(
      'workoutSnapshots',
      treino('ruim', undefined, { title: '' }),
      treino('bom'),
    );
    await sincronizar(celular, tablet);
    expect(celular.conta.estado()).toMatchObject({ pendentes: 0, recusados: 1 });
    await sincronizar(celular);
    expect(celular.conta.estado().recusados).toBe(1);
    expect(await tablet.ids('exercises')).toEqual(['meu']);
    expect(await tablet.ids('workoutSnapshots')).toEqual(['bom']);
    expect(await tablet.ids('activeWorkouts')).toEqual([]);
    const servidorTodo = JSON.stringify(servidor.sqlite.prepare('SELECT * FROM registros').all());
    expect(servidorTodo).not.toMatch(/sk-inventada|active_rest_timer|sistema/);
    // Consertado, vai.
    await celular.gravar('workoutSnapshots', treino('ruim'));
    await sincronizar(celular, tablet);
    expect(await tablet.ids('workoutSnapshots')).toEqual(['bom', 'ruim']);
  });

  it('envia um histórico grande em lotes', async () => {
    const { celular, tablet } = await doisAparelhos();
    const nota = 'x'.repeat(20_000);
    await celular.gravar(
      'workoutSnapshots',
      ...Array.from({ length: 130 }, (_, i) => treino(`t${i}`, undefined, { notes: nota })),
    );
    await sincronizar(celular, tablet);
    expect(await tablet.ids('workoutSnapshots')).toHaveLength(130);
  });

  it('sem nada novo, não gasta pedido ao gravar', async () => {
    const { celular } = await doisAparelhos();
    const antes = servidor.pedidos.length;
    await celular.conta.sincronizar({ soSeMudou: true });
    expect(servidor.pedidos.length).toBe(antes);
    let avisos = 0;
    const parar = aoGravar(() => (avisos += 1));
    await celular.gravar('activeWorkouts', { id: 'w' });
    await celular.gravar('workoutSnapshots', treino('t'));
    parar();
    expect(avisos).toBe(1);
  });
});

describe('troca de conta no mesmo aparelho', () => {
  it('não mistura os dados de duas pessoas', async () => {
    const aparelho = criarAparelho();
    await aparelho.gravar('workoutSnapshots', treino('da-ana'));
    await aceitar(aparelho, 'ana');
    await sincronizar(aparelho);
    await aparelho.conta.sair();
    expect(await aparelho.ids('workoutSnapshots')).toEqual([]);

    await aceitar(aparelho, 'bia');
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual([]);
    await aparelho.gravar('workoutSnapshots', treino('da-bia'));
    await sincronizar(aparelho);

    await aparelho.conta.sair();
    await aparelho.conta.entrar({ usuario: 'ana', senha: SENHA });
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual(['da-ana']);
    const donos = servidor.sqlite.prepare('SELECT conta_id, id FROM registros ORDER BY id').all();
    expect(donos.map((linha) => ({ ...linha }))).toEqual([
      { conta_id: 'conta-ana', id: 'da-ana' },
      { conta_id: 'conta-bia', id: 'da-bia' },
    ]);
  });

  it('outra pessoa entra por cima de uma sessão aberta ou caída', async () => {
    const aparelho = criarAparelho();
    await aceitar(aparelho, 'ana');
    await aparelho.gravar('workoutSnapshots', treino('da-ana'));
    // Sem sincronizar e sem sair: o treino da Ana ainda só existe aqui.
    await aceitar(aparelho, 'bia');
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual([]);
    expect(servidor.sqlite.prepare('SELECT COUNT(*) AS n FROM registros').get()!.n).toBe(0);
    await aparelho.conta.entrar({ usuario: 'ana', senha: SENHA });
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual(['da-ana']);
  });

  it('aba antiga com o cookie da outra conta não envia nada', async () => {
    const aparelho = criarAparelho();
    await aceitar(aparelho, 'ana');
    const outra = servidor.navegador();
    await outra.pedir('convite/aceitar', {
      codigo: servidor.convidar('bia'),
      usuario: 'bia',
      chave: 'ab'.repeat(32),
    });
    aparelho.navegador.pote.cookie = outra.pote.cookie;
    await aparelho.gravar('workoutSnapshots', treino('da-ana'));
    expect((await aparelho.conta.sincronizar()).situacao).toBe('sessao-caiu');
    expect(servidor.sqlite.prepare('SELECT COUNT(*) AS n FROM registros').get()!.n).toBe(0);
  });

  it('não entrega o banco de alguém se o registro do aparelho sumir', async () => {
    const aparelho = criarAparelho();
    await aceitar(aparelho, 'ana');
    await aparelho.gravar('workoutSnapshots', treino('da-ana'));
    await sincronizar(aparelho);
    localStorage.setItem('tita-contas-v1', '');
    await aceitar(aparelho, 'bia');
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual([]);
  });

  it('pergunta sobre o uso sem conta: deixar separa, juntar soma', async () => {
    const aparelho = criarAparelho();
    await aparelho.gravar('workoutSnapshots', treino('avulso'));
    const codigo = servidor.convidar('ana');
    await aparelho.conta.aceitarConvite({
      codigo,
      usuario: 'ana',
      senha: SENHA,
      dadosDoAparelho: 'deixar',
    });
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual([]);
    await aparelho.conta.sair();
    expect(await aparelho.ids('workoutSnapshots')).toEqual(['avulso']);
    await aparelho.conta.entrar({ usuario: 'ana', senha: SENHA, dadosDoAparelho: 'juntar' });
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual(['avulso']);
    expect(await aparelho.conta.dadosSemConta()).toMatchObject({ treinos: 0 });
  });

  it('sair apagando exige tudo enviado', async () => {
    const aparelho = criarAparelho();
    await aceitar(aparelho, 'ana');
    await sincronizar(aparelho);
    const banco = aparelho.banco();
    await aparelho.gravar('workoutSnapshots', treino('t1'));
    servidor.online = false;
    await expect(aparelho.conta.sair({ apagarDoAparelho: true })).rejects.toThrow('Ainda há dados');
    expect(aparelho.registro().conta).not.toBeNull();
    servidor.online = true;
    await aparelho.conta.sair({ apagarDoAparelho: true });
    expect(aparelho.registro().bancos).toEqual({});
    await aparelho.conta.entrar({ usuario: 'ana', senha: SENHA });
    expect(aparelho.banco()).not.toBe(banco);
    await sincronizar(aparelho);
    expect(await aparelho.ids('workoutSnapshots')).toEqual(['t1']);
  });
});

describe('sessão e constância no aparelho', () => {
  it('sessão revogada cai sem perder o que está no aparelho', async () => {
    const { celular, tablet } = await doisAparelhos();
    await celular.conta.sair({ todos: true });
    await tablet.gravar('workoutSnapshots', treino('t1'));
    expect(await tablet.conta.sincronizar()).toMatchObject({ situacao: 'sessao-caiu' });
    expect(await tablet.ids('workoutSnapshots')).toEqual(['t1']);
    await tablet.conta.entrar({ usuario: 'ana', senha: SENHA });
    await sincronizar(tablet);
    expect(tablet.conta.estado()).toMatchObject({ situacao: 'conectada', pendentes: 0 });
  });

  it('sair sem internet avisa o servidor quando a rede volta', async () => {
    const aparelho = criarAparelho();
    await aceitar(aparelho, 'ana');
    servidor.online = false;
    await aparelho.conta.sair();
    expect(aparelho.conta.estado().situacao).toBe('sem-conta');
    servidor.online = true;
    await aparelho.conta.sincronizar();
    expect(servidor.sqlite.prepare('SELECT COUNT(*) AS n FROM sessoes').get()!.n).toBe(0);
    expect(aparelho.registro().sairPendente).toBe(false);
  });

  it('constância funciona sem conta e segue os dias das rotinas', async () => {
    const aparelho = criarAparelho();
    await aparelho.gravar('routines', rotina('r1', 'SEGUNDA'), rotina('r2', 'QUARTA'));
    await aparelho.gravar('workoutSnapshots', treino('t1'));
    const { semana, dias } = await aparelho.conta.minhaConstancia();
    // O primeiro treino foi na segunda, então a semana inteira conta.
    expect(semana).toMatchObject({ feitos: 1, planejados: 2, emAndamento: true });
    expect(dias[0]).toMatchObject({ rotina: 'Ombro', planejado: true });
    expect(servidor.pedidos).toEqual([]);

    await aparelho.conta.definirDias([0]);
    expect((await aparelho.conta.minhaConstancia()).semana.cumprida).toBe(true);
  });

  it('o grupo vê a constância e a última resposta fica para quando faltar rede', async () => {
    const daAna = criarAparelho();
    await aceitar(daAna, 'ana', 'g');
    await daAna.gravar('routines', rotina('r1', 'SEGUNDA'));
    await daAna.gravar('workoutSnapshots', treino('t1'));
    await sincronizar(daAna);
    const daBia = criarAparelho();
    await aceitar(daBia, 'bia', 'g');
    const { pessoas } = await daBia.conta.constanciaDoGrupo();
    expect(pessoas[0]).toMatchObject({ nome: 'ana', constancia: { sequencia: 1 } });
    servidor.online = false;
    expect((await daBia.conta.constanciaDoGrupo()).pessoas).toEqual(pessoas);
    servidor.online = true;
    expect((await daAna.conta.compartilhar(false)).compartilha).toBe(false);
    expect((await daBia.conta.constanciaDoGrupo()).pessoas[0]).toMatchObject({ constancia: null });
  });
});
