import { AxeBuilder } from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { createProgramLink } from '../../src/backup/program-link.js';

const MIDIA = 'https://tita-midia-3d.ejorgeotavares.workers.dev/**';
const arquivo = (nome: string) => readFileSync(`tests/fixtures/midia-3d/${nome}`);
const partes: readonly [RegExp, () => Buffer, string][] = [
  [/\/clips\//, () => gunzipSync(arquivo('clip.bin.gz')), 'application/octet-stream'],
  [/\/rigs\/.*\.json$/, () => gunzipSync(arquivo('rig.json.gz')), 'application/json'],
  [/\/rigs\//, () => gunzipSync(arquivo('rig.bin.gz')), 'application/octet-stream'],
  [/\/skins\//, () => arquivo('skin.jpg'), 'image/jpeg'],
];

/** Responde o endereço da mídia com um agachamento pequeno, para o teste não depender da internet. */
export async function servirMidia(contexto: BrowserContext, pedidos: string[] = []) {
  await contexto.route(MIDIA, (rota) => {
    const { pathname } = new URL(rota.request().url());
    pedidos.push(pathname);
    const parte = partes.find(([padrao]) => padrao.test(pathname));
    if (!parte) return rota.fulfill({ status: 404, body: '' });
    return rota.fulfill({
      body: parte[1](),
      contentType: parte[2],
      headers: { 'access-control-allow-origin': '*' },
    });
  });
}

export const test = base.extend<{ midia: string[] }>({
  midia: [
    async ({ context }, use) => {
      const pedidos: string[] = [];
      await servirMidia(context, pedidos);
      await use(pedidos);
    },
    { auto: true },
  ],
});
export { expect };

/** No WebKit, o Playwright não enxerga o que o service worker pede, e a mídia falsa não entraria. */
export const midiaVisivel: Parameters<typeof test.use>[0] = {
  serviceWorkers: ({ browserName, serviceWorkers }, use) =>
    use(browserName === 'webkit' ? 'block' : serviceWorkers),
};

export const CELULAR = { width: 390, height: 844 };
export const treinoDeExemplo = readFileSync(
  'tests/fixtures/treino-exemplo.titan-program.json',
  'utf8',
);

/** Uma segunda-feira, para o treino do dia ser sempre o mesmo. */
export const segundaFeira = (page: Page) =>
  page.clock.install({ time: new Date('2026-12-28T18:00:00-03:00') });

/** Faz a série da vez, preenchendo só o que está vazio. */
export async function fazerSerie(page: Page) {
  const serie = page.locator('.tita-block[data-open] .tita-set-row[data-current]');
  const campos = serie.locator('input[inputmode]');
  for (let i = 0; i < (await campos.count()); i++) {
    const campo = campos.nth(i);
    if (await campo.inputValue()) continue;
    await campo.fill('10');
    await campo.blur();
  }
  const botao = await serie.locator('[data-testid^="complete-set-btn"]').elementHandle();
  await botao!.click();
  // Espera a marca aparecer. Terminado o exercício, a série some da tela.
  await expect
    .poll(() =>
      botao!.evaluate(
        (el) =>
          !el.isConnected ||
          (el as HTMLInputElement).ariaChecked === 'true' ||
          (el as HTMLInputElement).checked,
      ),
    )
    .toBeTruthy();
}

export const SUPINO = '00000000-0000-4000-8000-000000000001';
export const PUXADA = '00000000-0000-4000-8000-000000000007';

/** Traz o treino de exemplo pelo mesmo caminho de quem recebe um link. */
export async function trazerExemplo(page: Page) {
  const { hash } = new URL(await createProgramLink('http://x', treinoDeExemplo));
  await page.goto(`/app${hash}`);
  await page.getByTestId('confirm-json-import').click();
  await expect(page.getByTestId('import-notice')).toBeVisible();
}

/** Começa um treino livre com o supino e, se pedido, outros exercícios. */
export async function treinoLivre(
  page: Page,
  ids: string[] = [SUPINO],
  origem: string | null = '',
) {
  if (origem !== null) await page.goto(`${origem}/app`);
  await page.getByTestId('start-workout-button').click();
  for (const id of ids) {
    await page.getByRole('searchbox').fill(NOMES[id]!);
    await page.getByTestId(`pick-${id}`).click();
  }
  await page.getByTestId('confirm-exercises-button').click();
  await expect(page.locator('.tita-block[data-open]')).toBeVisible();
}
const NOMES: Record<string, string> = {
  [SUPINO]: 'supino reto com barra',
  [PUXADA]: 'puxada frontal na polia',
};

export const marcar = (page: Page, serie: number, kg: string, reps: string) =>
  test.step(`série ${serie}: ${kg} kg x ${reps}`, async () => {
    const linha = page.getByTestId(`set-row-${serie}`).first();
    await linha.getByLabel(`Carga série ${serie}`, { exact: true }).fill(kg);
    await linha.getByLabel(`Repetições série ${serie}`, { exact: true }).fill(reps);
    await linha.getByRole('checkbox').click();
    await expect(linha.getByRole('checkbox')).toBeChecked();
  });

export const pularDescanso = (page: Page) =>
  page.getByRole('button', { name: 'Pular descanso' }).click();

export async function finalizar(page: Page) {
  await page.getByTestId('finalize-workout-button').click();
  await page.getByTestId('confirm-finalize-button').click();
  await expect(page.getByTestId('workout-completion-summary')).toContainText('Treino salvo');
}

export async function semFalhasDeAcesso(page: Page) {
  // No meio da entrada o texto ainda está transparente e o contraste sai errado.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animacao) =>
            animacao.timeline === document.timeline &&
            animacao.effect?.getTiming().iterations !== Infinity,
        )
        .map((animacao) => animacao.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html.slice(0, 160))]),
  ).toEqual([]);
}

export const cabeNaLargura = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
