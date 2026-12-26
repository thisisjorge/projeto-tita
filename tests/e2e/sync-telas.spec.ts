import type { Browser, BrowserContext, Page } from '@playwright/test';
import { SENHA, criarConvites, pasta } from './apoio-contas.js';
import {
  CELULAR,
  cabeNaLargura,
  expect,
  fazerSerie,
  semFalhasDeAcesso,
  servirMidia,
  test,
} from './apoio.js';

// Precisa do servidor com D1. Rode com `node tests/e2e/sync-rodar.mjs`.
test.skip(!pasta, 'só roda por sync-rodar.mjs');

const capturas = process.env.TITA_CAPTURAS;
const foto = async (page: Page, nome: string) => {
  if (capturas) await page.screenshot({ path: `${capturas}/${nome}.png` });
};
async function aparelho(browser: Browser): Promise<[BrowserContext, Page]> {
  const contexto = await browser.newContext({ viewport: CELULAR, hasTouch: true });
  await servirMidia(contexto);
  return [contexto, await contexto.newPage()];
}
async function aceitar(page: Page, link: string, nome: string, usuario: string) {
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Conta de ${nome}`);
  await page.getByLabel('Usuário').fill(usuario);
  await page.getByLabel(/^Senha/).fill(SENHA);
  await semFalhasDeAcesso(page);
  await foto(page, `convite-${usuario}`);
  await page.getByTestId('accept-invite').click();
  await expect(page.getByTestId('home-week')).toBeVisible();
  // O convite não fica no endereço nem no histórico do navegador.
  expect(page.url()).not.toContain('convite=');
}
async function treinar(page: Page) {
  await page.goto('/app');
  await page
    .locator('.tita-home__routines button, [data-testid="start-today-routine-button"]')
    .first()
    .click();
  await expect(page.getByTestId('active-workout-session')).toBeVisible();
  const nome = (await page.getByRole('heading', { level: 1 }).textContent())!;
  const feitas = page.getByTestId('completed-sets-counter');
  const pular = page.getByRole('button', { name: 'Pular descanso' });
  await fazerSerie(page);
  await pular.click();
  await expect(feitas).toContainText('1 /');
  await page.getByTestId('finalize-workout-button').click();
  await page.getByTestId('confirm-finalize-button').click();
  await expect(page.getByTestId('workout-completion-summary')).toBeVisible();
  return nome;
}

test('pelas telas: convite, cinco dias, treino sem internet, segundo aparelho e a dupla', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const [linkDaAna, linkDaBia] = criarConvites(['Ana', 'Bia']);
  const [semRede, ana] = await aparelho(browser);
  const [, bia] = await aparelho(browser);
  await aceitar(ana, linkDaAna!, 'Ana', 'ana.telas');
  await aceitar(bia, linkDaBia!, 'Bia', 'bia.telas');

  // As duas contas abrem com os mesmos cinco dias, já valendo como o treino da semana.
  for (const page of [ana, bia]) {
    await page.goto('/app/routines');
    await expect(page.locator('.tita-routine-card__day')).toHaveText([
      'Segunda',
      'Terça',
      'Quarta',
      'Quinta',
      'Sexta',
    ]);
    await page.goto('/app');
    await expect(page.locator('.tita-home__routines li, .tita-today')).toHaveCount(5);
  }
  await foto(ana, 'rotinas');

  await ana.goto('/app');
  await ana.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await ana.waitForLoadState('networkidle');
  await semRede.setOffline(true);
  const nome = await treinar(ana);
  await ana.goto('/app/settings');
  const estado = ana.getByTestId('sync-status');
  await expect(estado).toHaveAttribute('data-state', 'sem-rede');
  await foto(ana, 'conta-sem-internet');
  await semRede.setOffline(false);
  await expect(estado).toContainText('Tudo salvo na sua conta', { timeout: 20_000 });
  await semFalhasDeAcesso(ana);
  await cabeNaLargura(ana);
  await foto(ana, 'conta');

  // Segundo aparelho da Ana, entrando pela página de entrada.
  const [, tablet] = await aparelho(browser);
  await tablet.goto('/');
  await tablet.getByRole('button', { name: 'Já tenho conta' }).click();
  await tablet.getByLabel('Usuário').fill('ana.telas');
  await tablet.getByLabel('Senha', { exact: true }).fill(SENHA);
  await tablet.getByTestId('sign-in').click();
  await expect(tablet.getByTestId('sync-status')).toContainText('Tudo salvo');
  await tablet.goto('/app/history');
  await expect(tablet.locator('[data-testid^="history-session-card"]')).toContainText(nome);
  await tablet.goto('/app/settings');
  await tablet.getByText('Aparelhos conectados').click();
  await expect(tablet.getByTestId('devices').locator('li')).toHaveCount(2);

  // A Bia vê o dia e o nome do treino da Ana. Carga, nunca.
  await bia.goto('/app/consistency');
  const dupla = bia.getByTestId('pair-consistency');
  await expect(dupla).toContainText('Ana');
  await dupla.locator('.tita-day[data-today]').click();
  await expect(dupla.locator('.tita-pair__day')).toContainText(nome);
  await expect(dupla).not.toContainText('kg');
  await semFalhasDeAcesso(bia);
  await cabeNaLargura(bia);
  await foto(bia, 'dupla');

  // Com as duas treinando, o mesmo dia mostra as duas.
  await treinar(bia);
  await bia.goto('/app/consistency');
  await dupla.locator('.tita-day[data-today]').click();
  await expect(dupla.locator('.tita-day[data-today]')).toHaveAttribute('aria-label', /Ana|Bia/);
  await foto(bia, 'dupla-as-duas');

  await ana.goto('/app/settings');
  await ana.getByTestId('share-consistency').click();
  await expect(ana.getByTestId('share-consistency')).not.toBeChecked();
  await expect(ana.getByTestId('share-consistency')).toBeEnabled();
  await bia.goto('/app/consistency');
  await expect(dupla).toContainText('Não está compartilhando os dias agora.');

  await bia.goto('/app/settings');
  await bia.getByTestId('sign-out').click();
  await bia.getByTestId('confirm-sign-out').click();
  // Sem conta, o aparelho volta vazio: os dados dela ficaram guardados à parte.
  await expect(bia.getByTestId('bring-workout-button')).toBeVisible();
});
