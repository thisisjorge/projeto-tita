// Monta a pasta que vai para o projeto de mídia no Cloudflare Pages, com links físicos em vez de cópias.
// node scripts/exercicios-3d/preparar-midia.mjs --pacote <pasta do pacote> --destino <pasta nova>
import { copyFile, link, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { pacote: { type: 'string' }, destino: { type: 'string' } },
});
if (!values.pacote || !values.destino) throw new Error('Informe --pacote e --destino.');

const MAX_FILES = 20_000;
const MAX_BYTES = 25 * 1024 * 1024;
let files = 0;
let bytes = 0;

async function place(from, to) {
  const { size } = await stat(from);
  if (size > MAX_BYTES) throw new Error(`Passa de 25 MB: ${from}`);
  await mkdir(path.dirname(to), { recursive: true });
  try {
    await link(from, to);
  } catch (error) {
    if (error.code === 'EXDEV') await copyFile(from, to);
    else if (error.code !== 'EEXIST') throw error;
  }
  files++;
  bytes += size;
}

for (const folder of ['clips', 'rigs', 'equipment', 'skins'])
  for (const name of await readdir(path.join(values.pacote, folder)))
    await place(path.join(values.pacote, folder, name), path.join(values.destino, folder, name));
await place(path.join(values.pacote, 'LICENSE.txt'), path.join(values.destino, 'LICENSE.txt'));

await writeFile(
  path.join(values.destino, '_headers'),
  `/*
  Access-Control-Allow-Origin: *
  Cross-Origin-Resource-Policy: cross-origin
  Cache-Control: public, max-age=3600, stale-while-revalidate=604800
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
`,
);
await writeFile(
  path.join(values.destino, 'index.html'),
  '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Mídia do Titã</title><p>Arquivos 3D do <a href="https://tita.jorgetavares.dev">Titã</a>.</p></html>\n',
);
await writeFile(path.join(values.destino, '404.html'), '<!doctype html><title>404</title>\n');
files += 3;
if (files > MAX_FILES) throw new Error(`São ${files} arquivos; o limite do Pages é ${MAX_FILES}.`);
console.log(`${files} arquivos, ${(bytes / 1024 / 1024).toFixed(1)} MB em ${values.destino}`);
