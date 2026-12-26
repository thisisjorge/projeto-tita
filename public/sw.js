/**
 * Service worker do Projeto Titã.
 *
 * 1. O shell fica em `tita-shell-${RELEASE_ID}` e é baixado na instalação.
 * 2. Dados do usuário nunca passam pelo cache.
 * 3. A versão anterior só é apagada quando a nova assume, e ela só assume com o aceite da pessoa
 *    (mensagem SKIP_WAITING). Nada de skipWaiting() na instalação.
 * 4. Miniaturas entram no cache conforme aparecem na tela. O 3D é guardado pela própria página
 *    (src/exercise-3d/store.ts), porque o app Android não tem service worker.
 */

const RELEASE_ID = 'v2.0.0';
const SHELL_CACHE = `tita-shell-${RELEASE_ID}`;
// As miniaturas sobrevivem às atualizações do shell.
const MEDIA_CACHE = 'tita-miniaturas-v1';

// Core static assets for application shell
const CORE_SHELL_ASSETS = [
  // BUILD_SHELL_ASSETS
  './',
  '/index.html',
  '/app',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/favicon.svg?v=ocre',
  '/favicon.ico?v=ocre',
  '/icons/favicon-16.png?v=ocre',
  '/icons/favicon-32.png?v=ocre',
  '/icons/apple-touch-icon.png',
];

// Install event: Pre-cache core shell resources
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then(async (cache) => {
        // Pre-cache core assets safely without aborting install if an optional asset is not yet ready
        for (const asset of CORE_SHELL_ASSETS) {
          try {
            await cache.add(asset);
          } catch (err) {
            console.warn(`[SW] Precache skipped for ${asset}:`, err);
          }
        }
      })
      .catch((err) => {
        console.error('[SW] Install failed, preserving last-good shell:', err);
        throw err;
      }),
  );
  // Task 10.2: DO NOT call self.skipWaiting() here.
  // The worker must remain in 'waiting' state until user/client approves update!
});

// Activate event: Clean up old shell caches, preserving last-good shell until new one is active
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys
            .filter(
              (key) =>
                ((key.startsWith('tita-shell-') || key.startsWith('projeto-tita-')) &&
                  key !== SHELL_CACHE) ||
                // Desenhos e GIFs do catálogo antigo, que o app não usa mais.
                key === 'tita-exercise-media-v1',
            )
            .map((key) => caches.delete(key)),
        );
      })
      .then(() => {
        return self.clients.claim();
      }),
  );
});

// Fetch event: Network-first for navigation, Cache-first for assets, exclude user data
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.pathname === '/routines'
  ) {
    event.respondWith(receiveSharedJson(request));
    return;
  }

  // 1. Only handle GET requests
  if (request.method !== 'GET') return;

  // 2. Only handle HTTP/HTTPS protocols
  if (!url.protocol.startsWith('http')) return;

  // 3. Exclude user data, sync endpoints, API calls from cache (REQ-8: user data isolated from cache)
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/sync/') ||
    url.pathname.includes('/user-data/') ||
    url.searchParams.has('user_data')
  ) {
    return;
  }

  // 4. Arquivos de outros sites (como o 3D) não passam por aqui.
  if (url.origin !== self.location.origin) return;

  // 5. Navigation requests: Network-first with Cache fallback to App Shell
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(networkFirstNavigation(request, SHELL_CACHE));
    return;
  }

  // Só as miniaturas que apareceram na tela, nunca o catálogo todo.
  if (url.pathname.startsWith('/exercicios/')) {
    event.respondWith(cacheFirst(request, MEDIA_CACHE));
    return;
  }

  // 6. Static shell assets: Cache-first with Network fallback
  event.respondWith(cacheFirst(request, SHELL_CACHE));
});

async function receiveSharedJson(request) {
  try {
    const form = await request.formData();
    const file = form.get('json');
    if (
      !file ||
      typeof file.text !== 'function' ||
      !file.name?.toLowerCase().endsWith('.json') ||
      file.size > 5_000_000
    ) {
      return Response.redirect('/routines?shareError=invalid', 303);
    }
    const text = await file.text();
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('tita-incoming-share', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', 'readwrite');
      transaction.objectStore('files').put({ name: file.name, text }, 'pending');
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
    return Response.redirect('/routines?shared=1', 303);
  } catch (error) {
    console.error('[SW] Shared JSON could not be received:', error);
    return Response.redirect('/routines?shareError=invalid', 303);
  }
}

// Message event: Listen for SKIP_WAITING signal from client upon user update approval
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    console.log('[SW] Received SKIP_WAITING from client. Activating new worker...');
    self.skipWaiting();
  }
});

/**
 * Network-first strategy for navigation requests with fallback to cached shell.
 */
async function networkFirstNavigation(request, cacheName) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cache = await caches.open(cacheName);
    const cachedResponse = await cache.match(request);
    if (cachedResponse) return cachedResponse;

    // Fallback for SPA routing (/app/* or /v2/*)
    const url = new URL(request.url);
    if (url.pathname.startsWith('/app') || url.pathname.startsWith('/v2')) {
      const appShell = await cache.match('/app');
      if (appShell) return appShell;
    }

    const indexFallback = await cache.match('/index.html');
    if (indexFallback) return indexFallback;

    return new self.Response('Sem internet. Abra o Titã uma vez com conexão para usar offline.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

/**
 * Cache-first strategy for static assets.
 */
async function cacheFirst(request, cacheName) {
  const cachedResponse = await caches.match(request);
  if (cachedResponse) {
    return cachedResponse;
  }

  try {
    const networkResponse = await fetch(request);
    // Arquivo que não existe volta como a página inicial, com status 200. Isso não pode ficar guardado.
    const isPage = networkResponse.headers.get('content-type')?.includes('text/html');
    if (networkResponse.status === 200 && !isPage) {
      const cache = await caches.open(cacheName);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    return new self.Response('', { status: 503, statusText: 'Offline Asset Unavailable' });
  }
}
