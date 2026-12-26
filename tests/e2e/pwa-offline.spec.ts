import { createOfflineOrigin } from '../helpers/offline-origin.js';
import {
  expect,
  finalizar,
  marcar,
  pularDescanso,
  test as base,
  treinoLivre,
  trazerExemplo,
} from './apoio.js';

const test = base.extend<{ offlineOrigin: Awaited<ReturnType<typeof createOfflineOrigin>> }>({
  offlineOrigin: async ({ baseURL }, use) => {
    const origin = await createOfflineOrigin(baseURL!);
    try {
      await use(origin);
    } finally {
      await origin.stop();
    }
  },
});

test('first worker activation preserves the completed workout summary without navigation', async ({
  page,
  offlineOrigin,
}) => {
  await page.addInitScript(() => {
    const register = ServiceWorkerContainer.prototype.register;
    const ready = new Promise<void>((resolve) =>
      window.addEventListener('qa:register-worker', () => resolve(), { once: true }),
    );
    ServiceWorkerContainer.prototype.register = async function (...args) {
      await ready;
      return register.apply(this, args);
    };
  });
  await treinoLivre(page, undefined, offlineOrigin.url);
  await marcar(page, 1, '60', '8');
  await pularDescanso(page);
  await finalizar(page);
  const summary = page.getByTestId('workout-completion-summary');
  await expect(summary).toContainText('480 kg');
  let navigations = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  await page.evaluate(() => window.dispatchEvent(new Event('qa:register-worker')));
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.waitForLoadState('networkidle');
  await expect(summary).toContainText('480 kg');
  expect(navigations).toBe(0);
});

test('first PWA installation prepares the shell for offline reload', async ({
  page,
  context,
  browserName,
  offlineOrigin,
}) => {
  await page.goto(offlineOrigin.url + '/app');
  await page.getByTestId('start-workout-button').waitFor();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('start-workout-button')).toBeVisible();
  const scriptsCached = await page.evaluate(async () =>
    Promise.all(
      [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map(async (script) =>
        Boolean(await caches.match(script.src)),
      ),
    ),
  );
  expect(scriptsCached.length).toBeGreaterThan(0);
  expect(scriptsCached.every(Boolean)).toBe(true);
  await offlineOrigin.stop();
  await expect(fetch(offlineOrigin.url + '/uncached-network-probe')).rejects.toThrow();
  if (browserName !== 'webkit') await context.setOffline(true);
  const reloaded = await page.reload();
  expect(reloaded?.fromServiceWorker()).toBe(true);
  await expect(page.getByTestId('start-workout-button')).toBeVisible();
  await expect(page.locator('.tita-sidebar nav button')).toHaveCount(4);
});

test('sem internet: navega por tudo, treina, termina e vê o resultado', async ({
  page,
  context,
}) => {
  await trazerExemplo(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await page.waitForLoadState('networkidle');
  await context.unrouteAll();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByTestId('connection-status')).toContainText('Sem internet');

  const ir = (nome: string) =>
    page.locator('.tita-sidebar').getByRole('button', { name: nome }).click();
  for (const nome of ['Exercícios', 'Rotinas', 'Constância']) {
    await ir(nome);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(nome);
  }
  await ir('Treino');
  await treinoLivre(page, undefined, null);
  await marcar(page, 1, '95', '8');
  await pularDescanso(page);
  await finalizar(page);
  await expect(page.getByTestId('workout-completion-summary')).toContainText('760 kg');
  await ir('Constância');
  await page.getByRole('link', { name: 'Histórico' }).click();
  await page.locator('[data-testid^="history-session-card"]').click();
  await expect(page.getByTestId('session-detail')).toContainText('95 kg × 8');

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('connection-status')).toHaveCount(0);
});

test('versão nova espera o treino acabar', async ({ page }) => {
  await treinoLivre(page);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('tita:sw-update-available', { detail: { hasActiveWorkout: true } }),
    ),
  );
  const aviso = page.getByTestId('pwa-update-banner');
  await expect(aviso).toContainText('Termine o treino e atualize depois.');
  await expect(page.getByTestId('active-workout-session')).toBeVisible();
  await page.locator('summary[aria-label="Opções do treino"]').click();
  await page.getByTestId('discard-workout-button').click();
  await page.getByTestId('confirm-discard-workout').click();
  await expect(aviso).toContainText('Já foi baixada.');
  await expect(page.getByTestId('pwa-update-now-button')).toHaveText('Atualizar agora');
});
