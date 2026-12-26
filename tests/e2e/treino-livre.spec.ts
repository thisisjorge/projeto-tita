import {
  CELULAR,
  PUXADA,
  SUPINO,
  cabeNaLargura,
  expect,
  finalizar,
  marcar,
  pularDescanso,
  semFalhasDeAcesso,
  test,
  treinoLivre,
} from './apoio.js';

test.use({ viewport: CELULAR });

test('monta na hora, recarrega no meio, termina e aparece no histórico e nas cargas', async ({
  page,
}) => {
  await treinoLivre(page);
  await marcar(page, 1, '90', '8');
  await expect(page.getByTestId('rest-timer-display')).toHaveAttribute('role', 'timer');
  await semFalhasDeAcesso(page);
  await page.reload();
  const linha = page.getByTestId('set-row-1');
  await expect(linha.getByLabel('Carga série 1', { exact: true })).toHaveValue('90');
  await expect(linha.getByLabel('Repetições série 1', { exact: true })).toHaveValue('8');
  await expect(linha.getByRole('checkbox')).toBeChecked();
  await pularDescanso(page);
  await finalizar(page);
  await expect(page.getByTestId('workout-completion-summary')).toContainText('720 kg');
  await page.getByRole('button', { name: 'Concluir' }).click();

  await page.goto('/app/history');
  await page.locator('[data-testid^="history-session-card"]').click();
  const sessao = page.getByTestId('session-detail');
  await expect(sessao).toContainText('Supino reto com barra');
  await expect(sessao).toContainText('90 kg × 8');
  await expect(page.getByRole('dialog')).toContainText('720 kg');

  await page.goto('/app/progress');
  await page.getByTestId(`progress-exercise-${SUPINO}`).click();
  await expect(page.getByTestId('progress-detail')).toContainText('90 kg');
  await expect(
    page.getByRole('img', { name: /Supino reto com barra em cada treino/ }),
  ).toBeVisible();
});

test('dois toques seguidos no + contam dois, sem esperar a gravação', async ({ page }) => {
  await treinoLivre(page);
  const linha = page.getByTestId('set-row-1');
  const reps = linha.getByLabel('Repetições série 1', { exact: true });
  await reps.fill('8');
  await reps.blur();
  await linha.getByRole('button', { name: 'Aumentar repetições' }).evaluate((mais) => {
    (mais as HTMLButtonElement).click();
    (mais as HTMLButtonElement).click();
  });
  await expect(reps).toHaveValue('10');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(reps).toHaveValue('10');
});

test('apagar para digitar de novo não perde nem estraga o que estava salvo', async ({ page }) => {
  await treinoLivre(page);
  const linha = page.getByTestId('set-row-1');
  const carga = linha.getByLabel('Carga série 1', { exact: true });
  const reps = linha.getByLabel('Repetições série 1', { exact: true });
  await carga.fill('20');
  await carga.fill('');
  await expect(carga).toHaveValue('');
  await carga.fill('22.5');
  await reps.fill('8');
  await linha.getByRole('button', { name: 'Aumentar repetições' }).click();
  await expect(reps).toHaveValue('9');
  await reps.fill('15');
  await reps.press('Tab');
  await linha.getByRole('checkbox').click();
  await expect(page.getByTestId('save-status-indicator')).toHaveText('tudo salvo');
  await page.reload();
  await expect(carga).toHaveValue('22.5');
  await expect(reps).toHaveValue('15');
  await expect(linha.getByRole('checkbox')).toBeChecked();
});

test('sem repetições a série não é marcada e o app diz o que falta', async ({ page }) => {
  await treinoLivre(page);
  const linha = page.getByTestId('set-row-1');
  await linha.getByRole('checkbox').click();
  await expect(linha.getByRole('status')).toHaveText('Faltam as repetições.');
  await expect(linha.getByRole('checkbox')).not.toBeChecked();
});

test('menu da série: teclado, Esc e exclusão que sobrevive a recarregar', async ({ page }) => {
  await treinoLivre(page);
  const menu = page.getByTestId('set-row-1').locator('summary');
  const remover = page.getByRole('button', { name: 'Remover série 1', exact: true });
  await menu.focus();
  await menu.press('Enter');
  await expect(remover).toBeVisible();
  const caixa = (await remover.boundingBox())!;
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(remover).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await remover.press('Enter');
  await expect(page.locator('.tita-set-row')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.tita-set-row')).toHaveCount(2);
});

test('no celular mais estreito os controles continuam grandes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await treinoLivre(page);
  await cabeNaLargura(page);
  const controles = page.locator(
    '.tita-set-row[data-current] .tita-set-row__controls :is(button, input)',
  );
  expect(await controles.count()).toBeGreaterThan(5);
  for (const controle of await controles.all()) {
    const caixa = (await controle.boundingBox())!;
    expect(Math.min(caixa.width, caixa.height)).toBeGreaterThanOrEqual(43.5);
  }
});

test('o descanso conta pelo relógio mesmo com o app em segundo plano', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-09-20T12:00:00Z') });
  await treinoLivre(page);
  await page.clock.pauseAt(new Date('2026-09-20T12:05:00Z'));
  await marcar(page, 1, '60', '10');
  const relogio = page.getByTestId('rest-timer-display');
  const segundos = async () => {
    const [, m, s] = /(\d+):(\d\d)/.exec((await relogio.textContent())!)!;
    return Number(m) * 60 + Number(s);
  };
  await expect.poll(segundos).toBeGreaterThan(30);
  const inicio = await segundos();
  await page.clock.fastForward(20_000);
  await expect.poll(segundos).toBe(inicio - 20);
  await page.getByRole('button', { name: 'Adicionar 15 segundos ao descanso' }).click();
  await expect.poll(segundos).toBe(inicio - 5);
  await page.clock.fastForward(10 * 60_000);
  await expect(relogio).toHaveCount(0);
  await page.clock.resume();
});

test('conjugar dois exercícios e voltar atrás', async ({ page }) => {
  await treinoLivre(page, [SUPINO, PUXADA]);
  await page.locator('.tita-exercise-options summary').first().click();
  await page.locator('[data-testid^="create-group-btn-"]').first().click();
  const dialogo = page.getByRole('dialog', { name: 'Conjugar exercícios' });
  for (const caixa of await dialogo.getByRole('checkbox').all()) await caixa.check();
  await dialogo.getByTestId('confirm-create-group-btn').click();
  await expect(page.getByRole('button', { name: /^Adicionar série em .* e / })).toBeVisible();
  await page.reload();
  await page.locator('.tita-exercise-options summary').first().click();
  await page.locator('[data-testid^="ungroup-btn-"]').first().click();
  await expect(page.getByRole('button', { name: /^Adicionar série em .* e / })).toHaveCount(0);
});

test('campos extras ligados nos Ajustes aparecem na série e ficam salvos', async ({ page }) => {
  await page.goto('/app/settings');
  const campos = page.locator('.tita-settings__fields').getByRole('checkbox');
  await expect(campos).toHaveCount(7);
  for (const campo of await campos.all()) await campo.check();
  await page.waitForTimeout(300);
  await page.reload();
  await expect(campos).toHaveCount(7);
  for (const campo of await campos.all()) await expect(campo).toBeChecked();
  await treinoLivre(page);
  const linha = page.getByTestId('set-row-1');
  await linha.getByRole('button', { name: 'Campos avançados da série 1' }).click();
  const notas = linha.getByTestId('advanced-fields-container-1').locator('input').last();
  await notas.fill('pausa embaixo');
  const tipo = linha.getByLabel('Tipo da série 1', { exact: true });
  await tipo.focus();
  await tipo.press('ArrowDown');
  await page.getByRole('option', { name: 'Aquecimento' }).click();
  await expect(tipo).toContainText('Aquecimento');
  await expect(page.getByTestId('save-status-indicator')).toHaveText('tudo salvo');
  await page.reload();
  await expect(tipo).toContainText('Aquecimento');
  await expect(linha).toContainText('pausa embaixo');
});

test('trocar um exercício no meio do treino', async ({ page }) => {
  await treinoLivre(page);
  await page.getByRole('button', { name: 'Trocar Supino reto com barra' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  await semFalhasDeAcesso(page);
  await dialogo.locator('.tita-substitution__candidate').first().click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole('button', { name: 'Trocar Supino reto com barra' })).toHaveCount(0);
});

test('descartar pede confirmação e Esc devolve o foco', async ({ page }) => {
  await treinoLivre(page);
  const abrir = async () => {
    await page.locator('summary[aria-label="Opções do treino"]').click();
    await page.getByTestId('discard-workout-button').click();
  };
  await abrir();
  const dialogo = page.getByRole('dialog', { name: 'Descartar este treino?' });
  await expect(dialogo).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(page.getByTestId('active-workout-session')).toBeVisible();
  await abrir();
  await page.getByTestId('confirm-discard-workout').click();
  await expect(page.getByTestId('no-active-workout-view')).toBeVisible();
});

test('toque antes de o banco abrir não se perde', async ({ page }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    const ready = new Promise<void>((resolve) =>
      window.addEventListener('qa:release-database', () => resolve(), { once: true }),
    );
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args);
      Object.defineProperty(request, 'onsuccess', {
        set(handler: IDBOpenDBRequest['onsuccess']) {
          request.addEventListener('success', (event) => {
            void ready.then(() => handler?.call(request, event));
          });
        },
      });
      return request;
    };
  });
  await page.goto('/app');
  const iniciar = page.getByTestId('start-workout-button');
  await expect(iniciar).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('qa:release-database')));
  await expect(iniciar).toBeEnabled();
});
