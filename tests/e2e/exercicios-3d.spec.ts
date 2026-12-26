import type { Page } from '@playwright/test';
import { CELULAR, expect, servirMidia, test } from './apoio.js';

test.use({ viewport: CELULAR });
const SUPINO = '00000000-0000-4000-8000-000000000001';
const palco = (page: Page) => page.locator('.tita-exercise-sheet .tita-3d__stage');

test('percorrer a lista não baixa 3D; abrir um exercício baixa só o dele', async ({
  page,
  midia,
}) => {
  await page.goto('/app/library');
  await page.getByRole('searchbox').fill('remada');
  await expect(page.locator('[data-testid^="exercise-card-"]').first()).toBeVisible();
  await page.mouse.wheel(0, 4000);
  expect(midia).toEqual([]);

  await page.getByRole('searchbox').fill('supino reto com barra');
  await page.getByTestId(`exercise-card-${SUPINO}`).click();
  await expect(palco(page)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  expect(midia.filter((caminho) => caminho.includes('/clips/'))).toEqual([
    '/clips/barbell-bench-press-male.bin',
  ]);

  const quadro = () => palco(page).screenshot();
  const antes = await quadro();
  await page.waitForTimeout(500);
  expect(Buffer.compare(antes, await quadro())).not.toBe(0);

  await expect(page.getByRole('region', { name: 'Músculos trabalhados' })).toContainText('%');
  const erros = page.getByRole('region', { name: 'Erros comuns' });
  await erros.getByRole('button').first().click();
  await expect(erros.getByRole('group', { name: 'Comparar execução' })).toBeVisible();
});

test('a escolha entre homem e mulher vale para as fotos e fica no aparelho', async ({ page }) => {
  await page.goto('/app/library');
  await page.getByRole('button', { name: 'Mulher' }).click();
  const foto = page.getByTestId(`exercise-card-${SUPINO}`).locator('img');
  await expect(foto).toHaveAttribute('src', /-female\.webp$/);
  await page.reload();
  await expect(foto).toHaveAttribute('src', /-female\.webp$/);
});

test('uma falha passageira é tentada de novo sozinha', async ({ page }) => {
  let falhas = 0;
  await page.route('**/clips/**', (rota) =>
    falhas++ === 0 ? rota.fulfill({ status: 404, body: '' }) : rota.fallback(),
  );
  await page.goto('/app/library');
  await page.getByTestId(`exercise-card-${SUPINO}`).click();
  await expect(palco(page)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  expect(falhas).toBe(2);
});

test('o que já foi visto abre sem internet; o que não foi mostra a imagem', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: CELULAR });
  await servirMidia(contexto);
  const page = await contexto.newPage();
  await page.goto('/app/library');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.getByTestId(`exercise-card-${SUPINO}`).click();
  await expect(palco(page)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  await page.reload();
  await expect(page.getByTestId(`exercise-card-${SUPINO}`)).toBeVisible();

  await contexto.unrouteAll();
  await contexto.setOffline(true);
  await page.reload();
  await page.getByTestId(`exercise-card-${SUPINO}`).click();
  await expect(palco(page)).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
  await page.keyboard.press('Escape');
  await page.getByTestId('exercise-card-00000000-0000-4000-8000-000000000002').click();
  await expect(palco(page)).toHaveAttribute('data-status', 'offline', { timeout: 15_000 });
  await expect(palco(page).locator('img')).toBeVisible();
  await contexto.close();
});

test('sem WebGL a ficha continua inteira, com a imagem', async ({ page, midia }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...tudo: unknown[]
    ) {
      return String(tudo[0]).includes('webgl') ? null : Reflect.apply(original, this, tudo);
    } as typeof original;
  });
  await page.goto('/app/library');
  await page.getByTestId(`exercise-card-${SUPINO}`).click();
  await expect(palco(page)).toHaveAttribute('data-status', 'unsupported');
  await expect(palco(page).locator('img')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Músculos trabalhados' })).toBeVisible();
  expect(midia).toEqual([]);
});
