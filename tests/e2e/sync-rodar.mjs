/**
 * Ponta a ponta das contas: compila o app, sobe `wrangler pages dev` com um D1 local descartável e
 * roda sync-contas.spec.ts (o motor) e sync-telas.spec.ts (as telas). Não fala com a Cloudflare.
 *
 *   node tests/e2e/sync-rodar.mjs
 *
 * O wrangler não é dependência do projeto: instale com `npm i --no-save wrangler` ou aponte a
 * variável WRANGLER para um wrangler.js.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pasta = mkdtempSync(join(tmpdir(), 'tita-contas-'));
const app = join(pasta, 'app');
const estado = join(pasta, 'estado');
const config = join(pasta, 'wrangler.json');
const porta = process.env.PORTA ?? '8799';
const endereco = `http://localhost:${porta}`;
const windows = process.platform === 'win32';
const wrangler = process.env.WRANGLER ?? 'node_modules/wrangler/bin/wrangler.js';
const opcoes = {
  stdio: 'inherit',
  env: {
    ...process.env,
    WRANGLER: wrangler,
    WRANGLER_SEND_METRICS: 'false',
    WRANGLER_HIDE_BANNER: 'true',
    CI: '1',
  },
};
const node = (...argumentos) => rodar(process.execPath, argumentos);
const d1 = (...argumentos) =>
  node(
    ...[wrangler, 'd1', 'execute', 'tita', '--local', '--yes', '-c', config],
    ...['--persist-to', estado, ...argumentos],
  );

function rodar(comando, argumentos, extra = {}) {
  const { status } = spawnSync(comando, argumentos, { ...opcoes, ...extra });
  if (status !== 0) throw new Error(`Falhou (${status}): ${argumentos.slice(0, 4).join(' ')}`);
}

let servidor;
try {
  writeFileSync(
    config,
    JSON.stringify({
      name: 'tita-local',
      compatibility_date: '2026-06-01',
      d1_databases: [{ binding: 'DB', database_name: 'tita', database_id: 'tita-local' }],
    }),
  );
  node(
    'node_modules/vite/bin/vite.js',
    ...[
      'build',
      '--config',
      'tests/e2e/sync-vite.config.ts',
      '--outDir',
      app,
      '--logLevel',
      'warn',
    ],
  );
  d1('--file', 'migracoes/0001_contas.sql');
  d1('--file', 'migracoes/0002_convidar.sql');
  d1('--file', 'migracoes/0003_zoeira.sql');
  servidor = spawn(
    process.execPath,
    [
      ...[wrangler, 'pages', 'dev', app, '--port', porta, '--d1', 'DB=tita-local'],
      ...['--persist-to', estado, '--compatibility-date', '2026-06-01', '--log-level', 'warn'],
    ],
    opcoes,
  );
  const limite = Date.now() + 60_000;
  while (!(await fetch(`${endereco}/api/conta`).catch(() => null))) {
    if (Date.now() > limite) throw new Error('O servidor local não subiu.');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  rodar(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', 'tests/e2e/sync-', ...process.argv.slice(2)],
    { env: { ...opcoes.env, TITA_BASE_URL: endereco, TITA_SYNC_PASTA: pasta } },
  );
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
} finally {
  if (servidor?.pid) {
    if (windows) spawnSync('taskkill', ['/PID', String(servidor.pid), '/T', '/F']);
    else servidor.kill();
  }
  // No Windows, o SQLite do servidor demora um instante para soltar os arquivos.
  rmSync(pasta, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
