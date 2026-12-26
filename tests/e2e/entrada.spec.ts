import { AxeBuilder } from '@axe-core/playwright';
import { createProgramLink } from '../../src/backup/program-link.js';
import { CELULAR, expect, midiaVisivel, test, treinoDeExemplo } from './apoio.js';

test.use(midiaVisivel);

for (const tema of ['dark', 'light'] as const) {
  test(`entrada explica o app e a busca funciona ali mesmo (${tema})`, async ({ page, midia }) => {
    await page.setViewportSize(CELULAR);
    await page.addInitScript((valor) => localStorage.setItem('tita-theme', valor), tema);
    await page.goto('/');
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page.locator('nav')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Veja o movimento. Anote a série.',
    );
    await expect(page.locator('.tita-landing__hero [data-status="ready"]')).toBeVisible({
      timeout: 15_000,
    });
    expect(midia.length).toBeGreaterThan(0);

    await page.getByRole('searchbox').fill('gluteo');
    await expect(page.locator('.tita-landing__search [role="status"]')).toContainText(
      'encontrados',
    );
    await page.getByRole('searchbox').fill('rosca martelo');
    await expect(page.locator('.tita-landing__search li').first()).toContainText('Rosca martelo');

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)])).toEqual([]);
  });
}

test('Começar abre o app e a entrada não volta', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Começar' }).first().click();
  await expect(page.getByTestId('bring-workout-button')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('bring-workout-button')).toBeVisible();
});

test('Já tenho conta leva para entrar na conta', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Já tenho conta' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByTestId('sign-in')).toBeVisible();
});

test('quem já tem treino cai direto no treino de hoje', async ({ page }) => {
  await page.goto(
    new URL(await createProgramLink('http://x', treinoDeExemplo)).hash.replace(/^/, '/'),
  );
  await page.getByTestId('confirm-json-import').click();
  await expect(page.getByTestId('import-notice')).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('tita-entrou'));
  await page.goto('/');
  await expect(page.getByTestId('no-active-workout-view')).toBeVisible();
  await expect(page.getByTestId('landing')).toHaveCount(0);
});

test('com movimento reduzido fica a imagem parada e nada de 3D é baixado', async ({
  page,
  midia,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.tita-landing__hero img')).toBeVisible();
  await page.waitForTimeout(1500);
  expect(midia).toEqual([]);
  await expect(page.locator('.tita-landing__hero canvas')).toHaveCount(0);
});
