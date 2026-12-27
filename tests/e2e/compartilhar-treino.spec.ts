import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { WorkoutSnapshot } from '../../src/domain/entities/workout-snapshot.js';
import { workoutOn } from '../helpers/year-fixture.js';
import { CELULAR, expect, midiaVisivel, test } from './apoio.js';

test.use(midiaVisivel);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const treino = workoutOn(
  '2026-12-22',
  {
    [id(1)]: [
      { kg: 60, reps: 12 },
      { kg: 80, reps: 8 },
    ],
    [id(3)]: [{ kg: 20, reps: 12 }],
  },
  { title: 'Peito e tríceps' },
);

async function abrir(page: Page, registro: WorkoutSnapshot = treino) {
  await page.setViewportSize(CELULAR);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/app');
  await expect(page.getByTestId('start-workout-button')).toBeEnabled({ timeout: 10_000 });
  await page.evaluate(
    (record) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('tita-db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('workoutSnapshots', 'readwrite');
          tx.objectStore('workoutSnapshots').put(record);
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    registro,
  );
  await page.goto('/app/history');
  await page.getByRole('button', { name: new RegExp(registro.title) }).click();
  await page.getByTestId('share-snapshot-btn').click();
  await expect(page.getByRole('dialog', { name: 'Compartilhar treino' })).toBeVisible();
}

const modelo = (page: Page, nome: string) =>
  page.getByRole('group', { name: 'Modelo', exact: true }).getByRole('button', { name: nome });

async function salvar(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Salvar' }).click(),
  ]);
  const png = readFileSync((await download.path())!);
  return {
    nome: download.suggestedFilename(),
    lados: [png.readUInt32BE(16), png.readUInt32BE(20)],
  };
}

test('cada modelo vira uma imagem quadrada', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', (erro) => erros.push(erro.message));
  await abrir(page);
  for (const nome of ['Simples', 'Boneco', 'Ficha', 'Peso', 'Transparente']) {
    await modelo(page, nome).click();
    await expect(modelo(page, nome)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('img', { name: `Cartão ${nome}` })).toBeInViewport({ ratio: 0.8 });
    expect(await salvar(page)).toEqual({
      nome: `tita-2026-12-22-${nome.toLowerCase()}.png`,
      lados: [1080, 1080],
    });
  }
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id: regra, nodes }) => [regra, nodes.map(({ html }) => html)])).toEqual(
    [],
  );
  expect(erros).toEqual([]);
});

test('envia o arquivo de verdade para o compartilhar do sistema', async ({ page }) => {
  await page.addInitScript(() => {
    const enviados: { nome: string; tipo: string; bytes: number }[] = [];
    Object.assign(window, { enviados });
    Object.assign(navigator, {
      canShare: () => true,
      share: async ({ files }: ShareData) => {
        files!.forEach((f) => enviados.push({ nome: f.name, tipo: f.type, bytes: f.size }));
      },
    });
  });
  await abrir(page);
  await page.getByTestId('share-workout-image').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { enviados: object[] }).enviados))
    .toEqual([
      { nome: 'tita-2026-12-22-simples.png', tipo: 'image/png', bytes: expect.any(Number) },
    ]);
});

test('esconder as cargas tira o cartão de peso', async ({ page }) => {
  await abrir(page);
  await expect(modelo(page, 'Peso')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Mostrar as cargas' }).uncheck();
  await expect(modelo(page, 'Peso')).toHaveCount(0);
});

test('o cartão de foto espera a pessoa escolher a foto', async ({ page }) => {
  await abrir(page);
  await modelo(page, 'Foto').click();
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  await page.getByTestId('photo-input').setInputFiles('tests/fixtures/midia-3d/skin.jpg');
  await expect(page.getByRole('button', { name: 'Trocar foto' })).toBeVisible();
  await expect(page.getByTestId('pick-photo')).toHaveCount(0);
  expect((await salvar(page)).lados).toEqual([1080, 1080]);
});

test('trocar o nome muda o cartão, o histórico e fica salvo', async ({ page }) => {
  await abrir(page);
  await expect(modelo(page, 'Zoeira')).toHaveCount(0);
  await page.getByLabel('Nome do treino').fill('Peito do Hulk');
  await expect(page.getByRole('img', { name: 'Cartão Simples: Peito do Hulk' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Peito do Hulk' })).toBeVisible();

  await page.getByTestId('rename-snapshot-btn').click();
  await expect(page.getByLabel('Nome do treino')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.type(' 2');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Peito do Hulk 2/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Peito do Hulk 2/ })).toBeVisible();
});

test('a zoeira aparece só na conta em que foi ligada e vira cartão', async ({ page, context }) => {
  const conta = { id: 'c1', nome: 'Bia', usuario: 'bia', compartilha: false, grupo: null };
  const pedidos: { titulo: string; anterior?: string }[] = [];
  await context.route('**/api/**', (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === '/api/conta')
      return rota.fulfill({ json: { conta: { ...conta, zoeira: true } } });
    if (caminho !== '/api/zoeira')
      return rota.fulfill({ status: 503, json: { erro: 'sem-banco', mensagem: 'Sem banco.' } });
    pedidos.push(rota.request().postDataJSON() as (typeof pedidos)[number]);
    if (pedidos.length === 1)
      return rota.fulfill({ status: 503, json: { erro: 'sem-ia', mensagem: 'A IA descansou.' } });
    return rota.fulfill({ json: { zoeira: `Vai ficar frango ${pedidos.length}.` } });
  });
  await page.addInitScript(
    (dados) => {
      const registro = { conta: dados, bancos: {}, semConta: 'tita-db' };
      localStorage.setItem('tita-contas-v1', JSON.stringify(registro));
    },
    { ...conta, zoeira: true },
  );
  await abrir(page);
  await modelo(page, 'Zoeira').click();
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  await page.getByRole('button', { name: 'Zoar meu treino' }).click();
  await expect(page.getByText('A IA descansou.')).toBeVisible();
  await page.getByRole('button', { name: 'Zoar meu treino' }).click();
  await page.getByRole('button', { name: 'Manda outra' }).click();
  await expect.poll(() => pedidos.length).toBe(3);
  expect(pedidos[2]).toMatchObject({ titulo: 'Peito e tríceps', anterior: 'Vai ficar frango 2.' });
  expect((await salvar(page)).lados).toEqual([1080, 1080]);
});
