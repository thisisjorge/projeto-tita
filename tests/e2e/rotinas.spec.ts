import type { Page } from '@playwright/test';
import { CELULAR, PUXADA, expect, semFalhasDeAcesso, test, trazerExemplo } from './apoio.js';

const DIAS = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];

async function criar(page: Page, nome: string, dia?: string) {
  await page.getByTestId('create-routine-btn').click();
  const editor = page.getByRole('dialog', { name: 'Nova rotina' });
  await editor.getByLabel('Nome da rotina').fill(nome);
  if (dia) await editor.getByTestId(`routine-weekday-${dia}`).locator('..').click();
  await editor.getByTestId('add-exercise-to-routine-btn').first().click();
  await page.getByRole('searchbox').fill('puxada frontal na polia');
  await page.getByTestId(`pick-${PUXADA}`).click();
  await page.getByTestId('confirm-exercises-button').click();
  await editor.getByTestId('save-routine-btn').click();
  await expect(editor).toBeHidden();
  await expect(page.getByTestId('routines-grid')).toContainText(nome);
}
const opcoes = (page: Page, nome: string) =>
  page
    .locator('[data-testid^="routine-card-"]')
    .filter({ hasText: nome })
    .locator('summary')
    .click();
const mais = (page: Page) => page.getByTestId('routine-more-actions').click();

test('criar, duplicar, arquivar e restaurar', async ({ page }) => {
  await page.goto('/app/routines');
  await criar(page, 'Costas e bíceps');
  await opcoes(page, 'Costas e bíceps');
  await page.locator('[data-testid^="duplicate-routine-btn-"]').click();
  const cartoes = page.locator('[data-testid^="routine-card-"]');
  await expect(cartoes).toHaveCount(2);
  await cartoes.last().locator('summary').click();
  await page.locator('[data-testid^="archive-routine-btn-"]:visible').click();
  await expect(cartoes).toHaveCount(1);
  await mais(page);
  await page.getByTestId('tab-archived-routines').click();
  await expect(cartoes).toHaveCount(1);
  await page.locator('[data-testid^="restore-routine-btn-"]').click();
  await expect(cartoes).toHaveCount(0);
  await page.goto('/app/routines');
  await expect(cartoes).toHaveCount(2);
});

test('ficha pronta entra nas rotinas', async ({ page }) => {
  await page.goto('/app/routines');
  await page.getByTestId('open-templates-btn').click();
  await expect(page.getByRole('dialog', { name: 'Fichas prontas' })).toBeVisible();
  await page.locator('[data-testid^="preview-template-"]').first().click();
  await page.getByTestId('clone-selected-template-btn').click();
  await expect(page.getByTestId('routines-grid')).toBeVisible();
});

test('a rotina do dia aparece na tela inicial e começa dali', async ({ page }) => {
  await page.goto('/app/routines');
  const hoje = DIAS[new Date().getDay()]!;
  await criar(page, 'Treino A', hoje);
  await criar(page, 'Treino B', hoje);
  await page.goto('/app');
  await expect(page.getByTestId('start-today-routine-button')).toHaveCount(2);
  await page.getByTestId('start-today-routine-button').first().click();
  await expect(page.getByTestId('active-workout-session')).toContainText('Treino A');
});

test('dia no nome de rotina antiga só é gravado depois de confirmar', async ({ page }) => {
  await page.goto('/app/routines');
  await criar(page, 'Quinta - PULL + PUSH B');
  await criar(page, 'Segunda - PULL A');
  await page.reload();
  await page.getByTestId('review-weekday-suggestions').click();
  const linhas = page.locator('.tita-routine-organizer__row');
  await expect(linhas).toHaveCount(2);
  await linhas.filter({ hasText: 'Quinta' }).getByRole('checkbox').uncheck();
  await page.getByTestId('apply-weekday-suggestions').click();
  const primeiro = page.locator('[data-testid^="routine-card-"]').first();
  await expect(primeiro.locator('.tita-routine-card__day')).toHaveText('Segunda');
  await page.reload();
  await expect(primeiro.locator('.tita-routine-card__day')).toHaveText('Segunda');
  await expect(page.getByTestId('review-weekday-suggestions')).toBeVisible();
});

test('dia da semana funciona pelo teclado', async ({ page }) => {
  await page.goto('/app/routines');
  await page.getByTestId('create-routine-btn').click();
  const editor = page.getByRole('dialog');
  const segunda = editor.getByRole('radio', { name: 'Segunda' });
  await segunda.focus();
  await page.keyboard.press('Space');
  await expect(segunda).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(editor.getByRole('radio', { name: 'Terça' })).toBeChecked();
});

test('Esc no seletor fecha só ele e devolve o foco ao editor', async ({ page }) => {
  await page.goto('/app/routines');
  await page.getByTestId('create-routine-btn').click();
  const botao = page.getByTestId('add-exercise-to-routine-btn').first();
  await botao.click();
  const seletor = page.getByRole('dialog', { name: 'Escolher exercícios' });
  await expect(seletor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(seletor).toBeHidden();
  await expect(page.getByTestId('save-routine-btn')).toBeVisible();
  await expect(botao).toBeFocused();
});

for (const largura of [320, 390, 834, 1440]) {
  test(`editor cheio em ${largura}px: tudo dentro da janela e fácil de tocar`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 844 });
    await trazerExemplo(page);
    await page.goto('/app/routines');
    await page.locator('[data-testid^="edit-routine-btn-"]').first().click();
    const dialogo = page.getByRole('dialog', { name: 'Editar rotina' });
    await expect(dialogo).toBeVisible();
    const fora = await dialogo.evaluate((elemento) => {
      const janela = elemento.querySelector('.tita-dialog')!.getBoundingClientRect();
      return [...elemento.querySelectorAll('button, input:not([type=radio]), select')]
        .filter((controle) => {
          const { width, height, left, right } = controle.getBoundingClientRect();
          const caixa = (controle as HTMLInputElement).type === 'checkbox';
          return width && (left < janela.left || right > janela.right || (!caixa && height < 40));
        })
        .map((controle) => controle.getAttribute('aria-label') ?? controle.textContent);
    });
    expect(fora).toEqual([]);
    await semFalhasDeAcesso(page);
    await dialogo.getByTestId('save-routine-btn').click();
    await expect(dialogo).toBeHidden();
  });
}

test('dados antigos em inglês aparecem em português sem serem regravados', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/app/routines');
  await page.getByTestId('empty-state').waitFor();
  const remada = '3f353d81-231a-52ea-a84d-36ae89aee8b5';
  const banco = (modo: 'gravar' | 'ler') =>
    page.evaluate(
      async ([id, acao]) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const pedido = indexedDB.open('tita-db');
          pedido.onsuccess = () => resolve(pedido.result);
          pedido.onerror = () => reject(pedido.error);
        });
        const tx = db.transaction(['programs', 'routines', 'workoutSnapshots'], 'readwrite');
        const rotina = tx.objectStore('routines').get('rt_legacy_ptbr');
        const historico = tx.objectStore('workoutSnapshots').get('snap_legacy_ptbr');
        if (acao === 'gravar') {
          tx.objectStore('programs').put({
            id: 'prog_legacy_ptbr',
            name: 'Push / Pull / Legs (PPL) 6x Semanal',
            templateRef: 'template-ppl-6x',
            active: false,
          });
          tx.objectStore('routines').put({
            id: 'rt_legacy_ptbr',
            name: 'Mon Pull',
            programId: 'prog_legacy_ptbr',
            exercises: [{ id: 'slot', exerciseId: id, order: 0, sets: [] }],
            groups: [],
          });
          tx.objectStore('workoutSnapshots').put({
            id: 'snap_legacy_ptbr',
            sourceRoutineId: 'rt_legacy_ptbr',
            title: 'Mon Pull',
            completedAt: '2026-09-20T12:00:00.000Z',
            exercises: [{ exerciseId: id, exerciseName: 'Row Chest', sets: [] }],
          });
        }
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
        return [rotina.result?.name, historico.result?.exercises[0].exerciseName];
      },
      [remada, modo] as const,
    );
  await banco('gravar');
  await page.reload();
  const cartao = page.getByTestId('routine-card-rt_legacy_ptbr');
  await expect(cartao.getByRole('heading')).toContainText('Puxar');
  await expect(cartao).toContainText('Remada apoiada na máquina');
  expect(await banco('ler')).toEqual(['Mon Pull', 'Row Chest']);
});
