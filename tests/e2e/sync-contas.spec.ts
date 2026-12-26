import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import type * as Sync from '../../src/sync/index.js';
import type { ActiveWorkoutService } from '../../src/services/active-workout-service.js';
import type { HistoryService } from '../../src/services/history-service.js';
import type { RoutineService } from '../../src/services/routine-service.js';

const pasta = process.env.TITA_SYNC_PASTA;
// Precisa do servidor com D1. Rode com `node tests/e2e/sync-rodar.mjs`.
test.skip(!pasta, 'só roda por sync-rodar.mjs');

declare const teste: {
  sync: typeof Sync;
  treinos: ActiveWorkoutService;
  rotinas: RoutineService;
  historico: HistoryService;
};

const SENHA = 'cavalo bateria grampo';

function criarConvites(): string[] {
  const saida = join(pasta!, 'convites');
  mkdirSync(saida, { recursive: true });
  const backup = join(saida, 'treino.json');
  const data = '2026-01-05T10:00:00.000Z';
  writeFileSync(
    backup,
    JSON.stringify({
      records: {
        routines: ['SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA'].map((weekday, i) => ({
          id: `ficha-${i}`,
          schemaVersion: 1,
          createdAt: data,
          updatedAt: data,
          name: `Ficha d'água ${i}`,
          weekday,
          exercises: [],
        })),
      },
    }),
  );
  const rodar = (...argumentos: string[]) => {
    const { status, stderr, stdout } = spawnSync(process.execPath, argumentos, {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
      shell: false,
    });
    expect(status, stderr + stdout).toBe(0);
    return stdout;
  };
  const texto = rodar(
    'src/sync/ferramentas/criar-convites.mjs',
    ...['--saida', saida, '--url', `${process.env.TITA_BASE_URL}/app`, '--grupo', 'Dupla'],
    ...['--pessoa', 'Ana Teste', '--pessoa', 'Bia Teste', '--treino', backup],
  );
  expect(texto).not.toContain('convite=');
  const arquivo = (fim: string) =>
    join(
      saida,
      readdirSync(saida).find((n) => n.endsWith(fim))!,
    );
  rodar(
    process.env.WRANGLER!,
    ...['d1', 'execute', 'tita', '--local', '--yes', '-c', join(pasta!, 'wrangler.json')],
    ...['--persist-to', join(pasta!, 'estado'), '--file', arquivo('.sql')],
  );
  return [...readFileSync(arquivo('-links.txt'), 'utf8').matchAll(/https?:\S+/g)].map(([l]) => l);
}

async function novoAparelho(browser: Browser, endereco = '/app'): Promise<Page> {
  const contexto = await browser.newContext();
  const pagina = await contexto.newPage();
  await pagina.goto(endereco);
  await pagina.waitForFunction(() => 'teste' in window);
  await pagina.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  return pagina;
}

const aceitar = (pagina: Page, usuario: string) =>
  pagina.evaluate(
    async ([nome, senha]) => {
      const codigo = teste.sync.codigoDoConvite()!;
      const convite = await teste.sync.verConvite(codigo);
      const conta = await teste.sync.aceitarConvite({ codigo, usuario: nome!, senha: senha! });
      return { convite, conta, endereco: location.href };
    },
    [usuario, SENHA],
  );
const entrar = (pagina: Page, usuario: string, senha = SENHA) =>
  pagina.evaluate(
    ([u, s]) =>
      teste.sync.entrar({ usuario: u!, senha: s! }).then(
        () => 'ok',
        (erro: Sync.ErroDaConta) => erro.codigo,
      ),
    [usuario, senha],
  );
const sincronizar = (pagina: Page) => pagina.evaluate(() => teste.sync.sincronizar());
const titulos = (pagina: Page) =>
  pagina.evaluate(async () =>
    (await teste.historico.getHistory({ pageSize: 50 })).pagination.items.map(({ title }) => title),
  );
const nomesDasRotinas = (pagina: Page) =>
  pagina.evaluate(async () => (await teste.rotinas.getRoutines()).map(({ name }) => name).sort());

test('duas pessoas, dois aparelhos, sem misturar nada', async ({ browser }) => {
  test.setTimeout(120_000);
  const [linkDaAna, linkDaBia] = criarConvites();

  const celular = await novoAparelho(browser, linkDaAna);
  const aceito = await aceitar(celular, 'ana.teste');
  expect(aceito.convite).toMatchObject({ nome: 'Ana Teste', grupo: 'Dupla', tipo: 'entrada' });
  expect(aceito.endereco).not.toContain('convite');
  const bia = await novoAparelho(browser, linkDaBia);
  await aceitar(bia, 'bia.teste');

  // As duas começam com a mesma ficha.
  expect(await sincronizar(celular)).toMatchObject({ sincronizacao: 'em-dia' });
  await sincronizar(bia);
  expect(await nomesDasRotinas(celular)).toHaveLength(5);
  expect(await nomesDasRotinas(bia)).toEqual(await nomesDasRotinas(celular));

  // Convite usado não abre de novo, e o cookie não aparece para o JavaScript.
  const curioso = await novoAparelho(browser, linkDaAna);
  expect(
    await curioso.evaluate(() =>
      teste.sync
        .verConvite(teste.sync.codigoDoConvite()!)
        .catch((erro: Sync.ErroDaConta) => erro.codigo),
    ),
  ).toBe('convite');
  expect(await celular.evaluate(() => document.cookie)).toBe('');
  const [cookie] = await celular.context().cookies();
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict' });

  // Ana treina sem internet, fecha e abre o app, e só depois a rede volta.
  await celular.context().setOffline(true);
  await celular.evaluate(async () => {
    const inicio = await teste.treinos.startWorkout({ title: 'Ombro da Ana' });
    if (inicio.type !== 'started') throw new Error(inicio.type);
    const { workout } = inicio;
    const comExercicio = await teste.treinos.addExercise(workout.id, {
      exerciseId: 'ex-teste',
      exerciseName: 'Desenvolvimento',
      initialSets: [{ weight: 77.5, reps: 8 }],
    });
    const serie = comExercicio.exercises[0]!.sets[0]!;
    await teste.treinos.updateSet(workout.id, 'ex-teste', serie.id, {
      weight: 77.5,
      reps: 8,
      completed: true,
    });
    await teste.treinos.finalizeWorkout(workout.id, Date.now() + 60_000);
  });
  await celular.reload();
  await celular.waitForFunction(() => 'teste' in window);
  expect(await sincronizar(celular)).toMatchObject({
    situacao: 'conectada',
    sincronizacao: 'sem-rede',
    pendentes: 1,
  });
  await celular.context().setOffline(false);
  // Sem chamar nada: volta sozinho.
  await celular.waitForFunction(() => {
    const { sincronizacao, pendentes } = teste.sync.estadoDaConta();
    return sincronizacao === 'em-dia' && pendentes === 0;
  });

  const tablet = await novoAparelho(browser);
  expect(await entrar(tablet, 'ana.teste')).toBe('ok');
  await sincronizar(tablet);
  expect(await titulos(tablet)).toEqual(['Ombro da Ana']);
  await tablet.goto('/app/history');
  await expect(tablet.getByText('Ombro da Ana').first()).toBeVisible();

  // Bia vê a constância da Ana e nada além dela.
  await sincronizar(bia);
  expect(await titulos(bia)).toEqual([]);
  const grupo = await bia.evaluate(() => teste.sync.constanciaDoGrupo());
  expect(grupo.pessoas).toMatchObject([
    { nome: 'Ana Teste', constancia: { dias: [{ rotina: 'Ombro da Ana' }] } },
  ]);
  expect(JSON.stringify(grupo)).not.toMatch(/77\.5|Desenvolvimento/);
  await celular.evaluate(() => teste.sync.compartilharConstancia(false));
  const escondido = await bia.evaluate(() => teste.sync.constanciaDoGrupo());
  expect(escondido.pessoas).toMatchObject([{ compartilha: false, constancia: null }]);

  // Editar e apagar no tablet chega ao celular.
  await tablet.evaluate(async () => {
    await teste.rotinas.updateRoutine('ficha-0', { name: 'Ficha nova' });
    await teste.rotinas.deleteRoutine('ficha-1');
    const { pagination } = await teste.historico.getHistory();
    await teste.historico.deleteSnapshot(pagination.items[0]!.id);
  });
  await sincronizar(tablet);
  await sincronizar(celular);
  expect(await titulos(celular)).toEqual([]);
  const rotinas = await nomesDasRotinas(celular);
  expect(rotinas).toHaveLength(4);
  expect(rotinas).toContain('Ficha nova');
  await sincronizar(bia);
  expect(await nomesDasRotinas(bia)).toHaveLength(5);

  // Bia entra no tablet da Ana: banco separado, e a sessão da Ana ali é encerrada.
  await Promise.all([tablet.waitForEvent('load'), entrar(tablet, 'bia.teste').catch(() => null)]);
  await tablet.waitForFunction(() => 'teste' in window);
  await sincronizar(tablet);
  expect(await nomesDasRotinas(tablet)).not.toContain('Ficha nova');

  // Sair de todos derruba a sessão da Bia no outro aparelho.
  await Promise.all([
    tablet.waitForEvent('load'),
    tablet.evaluate(() => teste.sync.sair({ todos: true })).catch(() => null),
  ]);
  expect(await sincronizar(bia)).toMatchObject({ situacao: 'sessao-caiu' });

  // Força bruta: depois de seis erros, nem a senha certa passa.
  const respostas: string[] = [];
  for (let i = 0; i < 7; i++) respostas.push(await entrar(curioso, 'ana.teste', `palpite ${i} x`));
  expect(respostas).toEqual([...Array(6).fill('credencial'), 'muitas-tentativas']);
  expect(await entrar(curioso, 'ana.teste')).toBe('muitas-tentativas');
});
