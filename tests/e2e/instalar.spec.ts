import { devices } from '@playwright/test';
import {
  cabeNaLargura,
  CELULAR,
  expect,
  segundaFeira,
  semFalhasDeAcesso,
  test,
  trazerExemplo,
} from './apoio.js';

const aviso = 'install-notice';

test.describe('iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent, viewport: CELULAR, hasTouch: true });

  test('o aviso ensina a instalar, some ao fechar e continua em Ajustes', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId(aviso).getByRole('button', { name: 'Ver como' }).click();
    const passos = page.getByRole('dialog', { name: 'Instale o Titã' });
    await expect(passos.getByRole('listitem')).toHaveCount(3);
    await expect(passos).toContainText('Adicionar à Tela de Início');
    await semFalhasDeAcesso(page);
    await passos.getByRole('button', { name: 'Entendi' }).click();
    await expect(passos).toBeHidden();

    await trazerExemplo(page);
    await page.goto('/app/settings');
    await expect(page.getByRole('button', { name: 'Ver como instalar' })).toBeVisible();
    await page.waitForTimeout(3000);
    await expect(page.getByTestId(aviso)).toBeHidden();
  });

  test('cabe em 320px e não aparece no meio do treino', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await segundaFeira(page);
    await trazerExemplo(page);
    await page.goto('/app');
    await expect(page.getByTestId(aviso)).toBeVisible();
    await cabeNaLargura(page);
    await semFalhasDeAcesso(page);
    await page.getByTestId('start-today-routine-button').press('Enter');
    await expect(page.locator('.tita-block[data-open]')).toBeVisible();
    await expect(page.getByTestId(aviso)).toBeHidden();
  });
});

test.describe('Android', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent, viewport: CELULAR, hasTouch: true });

  test('o botão abre a instalação do navegador', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => void (document.body.dataset.abriu = 'sim'),
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(evento);
    });
    await page.getByTestId(aviso).getByRole('button', { name: 'Instalar', exact: true }).click();
    await expect(page.locator('body')).toHaveAttribute('data-abriu', 'sim');
    await expect(page.getByTestId(aviso)).toBeHidden();
  });
});

test('no computador o aviso não aparece', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(3000);
  await expect(page.getByTestId(aviso)).toBeHidden();
});
