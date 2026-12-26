import { CELULAR, PUXADA, expect, semFalhasDeAcesso, test } from './apoio.js';

test('busca sem acento, filtro, favorito e exercício próprio', async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await page.goto('/app/library');
  const busca = page.getByRole('searchbox');
  const cartoes = page.locator('[data-testid^="exercise-card-"]');
  await busca.fill('elevacao lateral');
  await expect(cartoes.first()).toContainText('Elevação lateral');
  await busca.fill('supno reto');
  await expect(cartoes.first()).toContainText('Supino reto');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();

  await page.getByRole('group', { name: 'Filtro por grupo muscular' }).getByText('Costas').click();
  await busca.fill('puxada frontal na polia');
  await page.getByTestId(`exercise-card-${PUXADA}`).click();
  const ficha = page.getByRole('dialog');
  await expect(ficha.getByRole('heading', { name: 'Como fazer' })).toBeVisible();
  const favorito = page.getByTestId('detail-favorite-btn');
  await favorito.click();
  await expect(favorito).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByLabel('Qual lista mostrar').selectOption({ label: 'Favoritos' });
  await expect(cartoes).toHaveCount(1);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();

  await page.getByTestId('create-custom-exercise-btn').click();
  const criar = page.getByRole('dialog', { name: 'Criar exercício' });
  await semFalhasDeAcesso(page);
  await criar.getByLabel('Nome', { exact: true }).fill('Remada do quintal');
  await criar.getByRole('button', { name: 'Criar exercício', exact: true }).click();
  await expect(criar).toBeHidden();
  await page.keyboard.press('Escape');
  await busca.fill('quintal');
  await expect(cartoes.first()).toContainText('Remada do quintal');
});
