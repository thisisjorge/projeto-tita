import type { Page } from '@playwright/test';
import { createProgramLink } from '../../src/backup/program-link.js';
import { CELULAR, expect, fazerSerie, segundaFeira, test, treinoDeExemplo } from './apoio.js';

test.use({ viewport: CELULAR, hasTouch: true });

const caminho = async () => {
  const { pathname, hash } = new URL(await createProgramLink('http://x', treinoDeExemplo));
  return pathname + hash;
};
async function trazer(page: Page) {
  await page.goto(await caminho());
  await expect(page.getByTestId('program-preview')).toContainText('Empurrar');
  expect(new URL(page.url()).hash).toBe('');
  await page.getByTestId('confirm-json-import').click();
  await expect(page.getByTestId('import-notice')).toBeVisible();
}
const abrirTreinoDeHoje = async (page: Page) => {
  await page.getByTestId('start-today-routine-button').click();
  await expect(page.locator('.tita-block[data-open]')).toBeVisible();
};

test('segunda inteira: traz por link, conjugado, drop, fecha no meio, termina e vê o histórico', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await segundaFeira(page);
  await trazer(page);
  await abrirTreinoDeHoje(page);
  const feitas = page.getByTestId('completed-sets-counter');
  const descanso = page.getByTestId('rest-timer-display');

  for (let i = 0; i < 4; i++) await fazerSerie(page);
  await expect(descanso).toBeVisible();

  // A do conjugado: sem descanso. Depois da B, o descanso da volta.
  await fazerSerie(page);
  await expect(descanso).toHaveCount(0);
  await expect(feitas).toHaveText('5 / 16');
  await fazerSerie(page);
  await expect(descanso).toContainText('1:1');

  await page.reload();
  await expect(page.getByTestId('active-workout-session')).toBeVisible();
  for (let i = 0; i < 4; i++) await fazerSerie(page);

  // Drop set: a carga de cada queda fica registrada e aparece pronta na série seguinte.
  const queda = page.getByTestId('drop-1-1').locator('input').first();
  await queda.fill('7');
  await queda.blur();
  await fazerSerie(page);
  await expect(page.getByTestId('drop-2-1').locator('input').first()).toHaveValue('7');
  for (let i = 0; i < 5; i++) await fazerSerie(page);

  // Depois da última série não há descanso escondendo o botão de terminar.
  await expect(feitas).toHaveText('16 / 16');
  await expect(descanso).toHaveCount(0);
  await page.getByTestId('finalize-workout-button').click();
  await page.getByTestId('confirm-finalize-button').click();
  await expect(page.getByTestId('workout-completion-summary')).toContainText('Treino salvo');

  await page.goto('/app/history');
  await page.locator('[data-testid^="history-session-card"]').first().click();
  await expect(page.getByTestId('session-detail')).toContainText('Elevação lateral com halteres');
  await page.goto('/app/consistency');
  await expect(page.getByTestId('consistency-week')).toContainText('de 4 nesta semana');
  await expect(page.getByTestId('day-2026-12-28')).toHaveAttribute('data-state', 'done');

  // Na segunda seguinte as cargas das quedas já estão lá.
  await page.clock.setFixedTime(new Date('2027-01-04T18:00:00-03:00'));
  await page.goto('/app');
  await abrirTreinoDeHoje(page);
  for (let i = 0; i < 10; i++) await fazerSerie(page);
  await expect(page.getByTestId('drop-1-1').locator('input').first()).toHaveValue('7');
});

test('cluster: conta bloco por bloco, com 10 segundos entre eles', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-29T18:00:00-03:00') });
  await trazer(page);
  await abrirTreinoDeHoje(page);
  for (let i = 0; i < 9; i++) await fazerSerie(page);
  const bloco = page.getByTestId('block-done-btn-3');
  await expect(bloco).toHaveText('Fiz o bloco 1 de 4');
  await bloco.click();
  await expect(page.getByTestId('rest-timer-display')).toContainText('Próximo bloco');
  await expect(page.getByTestId('rest-timer-display')).toContainText(/0:(10|09)/);
  await page.reload();
  await expect(bloco).toHaveText('Fiz o bloco 2 de 4');
  for (let i = 0; i < 3; i++) await bloco.click();
  await expect(page.locator('.tita-set-row[data-current]')).not.toContainText('bloco');
});

test('o mesmo link de novo avisa em vez de duplicar', async ({ page }) => {
  await segundaFeira(page);
  await trazer(page);
  await page.goto('/app/settings');
  await page.goto(await caminho());
  await expect(page.getByTestId('program-repeated')).toBeVisible();
  await page.getByRole('button', { name: 'Agora não' }).click();
  await page.goto('/app/routines');
  await expect(page.getByTestId('routines-grid').locator(':scope > li')).toHaveCount(4);
});

test('link estragado não muda nada e diz o que houve', async ({ page }) => {
  await page.goto((await caminho()).slice(0, -30));
  await expect(page.getByRole('alert')).toContainText('incompleto');
  await page.goto('/app/routines');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});
