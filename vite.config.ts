import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Em desenvolvimento, os arquivos 3D saem da pasta que vai para o site de mídia. */
const midia3d = path.resolve(process.env.TITA_MIDIA_3D_DIR ?? '../tita-midia-3d');

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'tita-midia-3d-local',
      configureServer(server) {
        server.middlewares.use('/midia-3d', (request, response) => {
          const file = path.join(midia3d, decodeURIComponent((request.url ?? '/').split('?')[0]!));
          if (!file.startsWith(midia3d) || !existsSync(file) || !statSync(file).isFile()) {
            response.statusCode = 404;
            response.end();
            return;
          }
          createReadStream(file).pipe(response);
        });
      },
    },
    {
      name: 'tita-release-metadata',
      generateBundle(_options, bundle) {
        const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
        const commit =
          process.env.GITHUB_SHA ||
          process.env.CF_PAGES_COMMIT_SHA ||
          execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: readFileSync('public/sw.js', 'utf8')
            .replace(
              /const RELEASE_ID = '[^']+';/,
              `const RELEASE_ID = 'v${version}-${commit.slice(0, 12)}';`,
            )
            .replace(
              '  // BUILD_SHELL_ASSETS',
              Object.keys(bundle)
                .filter(
                  (file) =>
                    // O leitor 3D só é baixado quando a pessoa abre um exercício.
                    !file.includes('player-3d') &&
                    (file.endsWith('.js') ||
                      file.endsWith('.css') ||
                      /-latin-\d.*\.woff2$/.test(file)),
                )
                .sort()
                .map((file) => `  ${JSON.stringify('/' + file)},`)
                .join('\n'),
            ),
        });
        this.emitFile({
          type: 'asset',
          fileName: 'release.json',
          source: JSON.stringify({
            version: JSON.parse(readFileSync('package.json', 'utf8')).version,
            commit:
              process.env.GITHUB_SHA ||
              process.env.CF_PAGES_COMMIT_SHA ||
              execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
          }),
        });
      },
    },
  ],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules/three/') || id.includes('/exercise-3d/player/'))
            return 'player-3d';
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router/') ||
            id.includes('node_modules/react-router-dom/')
          ) {
            return 'vendor-react';
          }
        },
      },
    },
  },
});
