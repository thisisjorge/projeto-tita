import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test } from './apoio.js';
import type { WorkoutSnapshot } from '../../src/domain/entities/workout-snapshot.js';
import { plausibleYear, workoutOn } from '../helpers/year-fixture.js';

const BENCH = '00000000-0000-4000-8000-000000000001';

async function seed(page: Page, snapshots: WorkoutSnapshot[]) {
  await page.goto('/app');
  await expect(page.getByTestId('start-workout-button')).toBeEnabled({ timeout: 10_000 });
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('tita-db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('workoutSnapshots', 'readwrite');
          records.forEach((record) => tx.objectStore('workoutSnapshots').put(record));
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    snapshots,
  );
}

const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
};

const fitsWidth = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('Seu ano de treino e plano do ano', () => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 640 },
    { width: 1366, height: 900 },
  ]) {
    test(`da tela inicial ao cartaz e ao plano em ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize(viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.clock.setFixedTime(new Date(2026, 11, 26, 12));
      await seed(page, plausibleYear(2026));
      await page.reload();

      await page.getByRole('button', { name: 'Ver meu ano' }).click();
      await expect(page.getByRole('heading', { name: 'Seu ano de treino até aqui' })).toBeFocused();
      const headings = [
        'Ao todo',
        'Constância',
        'Peso levantado',
        'Recordes de carga',
        'O que você mais fez',
        'Seu cartaz de 2026',
      ];
      for (const name of headings) {
        await expectAccessible(page);
        expect(await fitsWidth(page)).toBe(true);
        await page.getByTestId('year-next').click();
        await expect(page.getByRole('heading', { name })).toBeFocused();
        if (name === 'Peso levantado') {
          const before = await page.getByText('É o peso de').textContent();
          await page.getByRole('button', { name: /^Contar em/ }).click();
          await expect(page.getByText('É o peso de')).not.toHaveText(before!);
          await expect(page.getByRole('heading', { name })).toBeVisible();
        }
      }

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Salvar imagem' }).click(),
      ]);
      expect(download.suggestedFilename()).toBe('tita-meu-ano-2026.png');
      const png = readFileSync((await download.path())!);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);

      await page.getByRole('button', { name: 'Plano de 2027' }).click();
      await expect(page.getByRole('heading', { name: 'Plano de 2027' })).toBeVisible();
      await expectAccessible(page);
      const chosen = page.locator('.tita-plan__options [aria-pressed="true"] strong');
      const target = Number(await chosen.textContent());
      await page.getByRole('button', { name: 'Aumentar treinos no ano' }).click();
      await page.getByTestId('save-plan').click();
      await expect(page.getByTestId('plan-progress')).toContainText(
        `${target + 1} treinos em 2027`,
      );

      await seed(page, [workoutOn('2027-01-04', { [BENCH]: [{ kg: 85 }] })]);
      await page.clock.setFixedTime(new Date(2027, 0, 5, 9));
      await page.goto('/app');
      const plan = page.getByTestId('home-year-plan');
      await expect(plan).toContainText(`1 de ${target + 1} treinos`);
      await expect(plan).toContainText('No ritmo da meta');
      await expect(plan).toContainText('85 de 90 kg');
      // Em janeiro a retrospectiva do ano que acabou continua à mão.
      await expect(page.getByTestId('home-year-review')).toContainText('treinos em 2026');
      await expectAccessible(page);
      expect(await fitsWidth(page)).toBe(true);
      expect(errors).toEqual([]);
    });
  }

  test('teclado, toque nas laterais, arrasto e fechar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(2026, 11, 26, 12));
    await seed(page, plausibleYear(2026));
    await page.goto('/app/consistency');
    await page.getByRole('button', { name: /Seu ano de treino|Ver meu ano/ }).click();
    const step = (n: number) => expect(page.getByText(`${n} de 7`)).toBeVisible();
    await step(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await step(2);
    await page.mouse.click(300, 120);
    await step(3);
    await page.mouse.click(40, 120);
    await step(2);
    await page.mouse.move(300, 130);
    await page.mouse.down();
    await page.mouse.move(120, 135, { steps: 4 });
    await page.mouse.up();
    await step(3);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/app\/consistency$/);
  });

  test('sem treino: nada na tela inicial, e as duas telas explicam o que falta', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 26, 12));
    await page.goto('/app');
    await expect(page.getByTestId('bring-workout-button')).toBeVisible();
    await expect(page.getByTestId('home-year-review')).toHaveCount(0);
    await page.goto('/app/year');
    await expect(page.getByRole('heading', { name: '2026 ainda não tem treino' })).toBeVisible();
    await page.goto('/app/plan');
    await expect(page.getByText('Ainda há pouco histórico')).toBeVisible();
    await page.getByTestId('save-plan').click();
    await expect(page.getByTestId('plan-progress')).toContainText('104 treinos em 2027');
    await page.getByRole('button', { name: 'Apagar plano' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar plano' }).click();
    await expect(page.getByTestId('save-plan')).toBeVisible();
  });
});
