import {
  cabeNaLargura,
  expect,
  segundaFeira,
  semFalhasDeAcesso,
  test,
  trazerExemplo,
} from './apoio.js';

const TELAS = [
  ['/app', 'segunda-feira, 28 de dezembro'],
  ['/app/routines', 'Rotinas'],
  ['/app/library', 'Exercícios'],
  ['/app/consistency', 'Constância'],
  ['/app/history', 'Histórico'],
  ['/app/progress', 'Cargas'],
  ['/app/plan', 'Plano de 2027'],
  ['/app/settings', 'Ajustes'],
] as const;

for (const [largura, altura, tema] of [
  [320, 568, 'dark'],
  [360, 640, 'light'],
  [390, 844, 'dark'],
  [430, 932, 'light'],
  [768, 1024, 'dark'],
  [1024, 768, 'light'],
  [1440, 900, 'dark'],
  [1440, 900, 'light'],
  [1920, 1080, 'dark'],
] as const) {
  test(`todas as telas com treino cabem e passam no axe em ${largura}x${altura} ${tema}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const erros: string[] = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await page.setViewportSize({ width: largura, height: altura });
    await page.addInitScript((valor) => localStorage.setItem('tita-theme', valor), tema);
    await segundaFeira(page);
    await trazerExemplo(page);
    for (const [caminho, titulo] of TELAS) {
      await page.goto(caminho);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(titulo);
      await cabeNaLargura(page);
      await semFalhasDeAcesso(page);
      const nav = page.locator('nav:visible').filter({ hasText: 'Constância' });
      await expect(nav).toHaveCount(1);
      const botoes = nav.getByRole('button');
      await expect(botoes).toHaveCount(4);
      for (const botao of await botoes.all()) {
        const caixa = (await botao.boundingBox())!;
        expect(Math.min(caixa.width, caixa.height)).toBeGreaterThanOrEqual(44);
      }
    }
    expect(erros).toEqual([]);
  });
}

for (const tema of ['dark', 'light']) {
  test(`primeira visita: cada tela vazia tem uma ação só em destaque (${tema})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((valor) => localStorage.setItem('tita-theme', valor), tema);
    for (const caminho of ['/app', '/app/routines', '/app/history', '/app/progress']) {
      await page.goto(caminho);
      await expect(page.getByTestId('empty-state')).toBeVisible();
      await expect(page.locator('main .tita-button--primary:visible')).toHaveCount(1);
      await cabeNaLargura(page);
      await semFalhasDeAcesso(page);
    }
  });
}

test('o tema escolhido vale em todas as telas e depois de recarregar', async ({ page }) => {
  await page.goto('/app');
  const html = page.locator('html');
  const trocar = page.getByRole('button', { name: 'Alternar tema claro e escuro' });
  const antes = (await html.getAttribute('data-theme'))!;
  await trocar.click();
  const depois = antes === 'light' ? 'dark' : 'light';
  await expect(html).toHaveAttribute('data-theme', depois);
  await page.goto('/app/library');
  await expect(html).toHaveAttribute('data-theme', depois);
});

test('o atalho de teclado leva ao conteúdo', async ({ page }) => {
  await page.goto('/app');
  await page.getByTestId('empty-state').waitFor();
  const atalho = page.locator('.tita-skip-link');
  await atalho.focus();
  await expect(atalho).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});

test('ícones e manifesto apontam para arquivos que existem', async ({ page, request }) => {
  await page.goto('/app');
  const icones = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
  const manifesto = await page.locator('link[rel="manifest"]').getAttribute('href');
  const { icons } = await (await request.get(manifesto!)).json();
  for (const url of [...icones, ...icons.map(({ src }: { src: string }) => src)]) {
    const resposta = await request.get(url);
    expect(resposta.status(), url).toBe(200);
    expect(resposta.headers()['content-type'], url).toContain('image/');
  }
});

test('endereços antigos continuam levando a algum lugar', async ({ page }) => {
  await page.goto('/app/legacy');
  await expect(page).toHaveURL(/\/app\/settings$/);
  await page.goto('/app/onboarding');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});

test('a marca do menu fica no meio da aba mesmo com barra de rolagem', async ({ page }) => {
  await page.setViewportSize({ width: 467, height: 700 });
  for (const rota of ['/app', '/app/routines', '/app/library', '/app/consistency']) {
    await page.goto(rota);
    const desvio = await page.locator('.tita-bottom-nav').evaluate(async (menu) => {
      (menu as HTMLElement).style.right = '15px';
      const marca = menu.querySelector('.tita-nav-pill')!;
      await Promise.all(marca.getAnimations().map(({ finished }) => finished));
      const meio = (elemento: Element) => {
        const { left, width } = elemento.getBoundingClientRect();
        return left + width / 2;
      };
      return Math.abs(meio(marca) - meio(menu.querySelector('[aria-current] svg')!));
    });
    expect(desvio).toBeLessThan(1);
  }
});
