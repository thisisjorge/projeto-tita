/**
 * Guarda no aparelho os arquivos 3D já vistos, para abrir de novo sem internet.
 * Fica na página, e não no service worker, porque o app Android não tem service worker.
 */
export const CACHE_3D = 'tita-3d-v1';
const INDEX_KEY = 'tita-3d-uso';
/** Um exercício novo pesa de 100 KB a 2 MB; os corpos e aparelhos são compartilhados. */
export const LIMIT_BYTES = 120 * 1024 * 1024;

type Usage = Record<string, [usedAt: number, bytes: number]>;

function readUsage(): Usage {
  try {
    return JSON.parse(localStorage.getItem(INDEX_KEY) ?? '{}') as Usage;
  } catch {
    return {};
  }
}

function writeUsage(usage: Usage): void {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(usage));
  } catch {
    // Sem espaço para o índice, o cache segue valendo.
  }
}

/** Arquivos usados há mais tempo primeiro, até caber no limite. */
export function toEvict(usage: Usage, limit = LIMIT_BYTES): string[] {
  let total = Object.values(usage).reduce((sum, [, bytes]) => sum + bytes, 0);
  const evicted: string[] = [];
  for (const [url, [, bytes]] of Object.entries(usage).sort((a, b) => a[1][0] - b[1][0])) {
    if (total <= limit) break;
    evicted.push(url);
    total -= bytes;
  }
  return evicted;
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE_3D);
  } catch {
    return null;
  }
}

async function remember(cache: Cache, url: string, bytes: number): Promise<void> {
  const usage = readUsage();
  usage[url] = [Date.now(), bytes];
  for (const old of toEvict(usage)) {
    if (old === url) continue;
    delete usage[old];
    await cache.delete(old);
  }
  writeUsage(usage);
}

export async function fetch3D(url: string, signal?: AbortSignal): Promise<Response> {
  const cache = await openCache();
  const saved = await cache?.match(url).catch(() => undefined);
  if (saved) {
    const usage = readUsage();
    usage[url] = [Date.now(), usage[url]?.[1] ?? Number(saved.headers.get('content-length') ?? 0)];
    writeUsage(usage);
    return saved;
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${response.status} em ${url}`);
  // Um site que devolve a página inicial no lugar do arquivo não pode ir para o cache.
  if (response.headers.get('content-type')?.includes('text/html'))
    throw new Error(`Resposta inesperada em ${url}`);
  if (cache) {
    const bytes = await response.clone().arrayBuffer();
    await cache
      .put(url, response.clone())
      .then(() => remember(cache, url, bytes.byteLength))
      .catch(() => {});
  }
  return response;
}

/** Espaço usado pelos exercícios guardados, para mostrar nos ajustes. */
export function storedBytes(): number {
  return Object.values(readUsage()).reduce((sum, [, bytes]) => sum + bytes, 0);
}

export async function clear3D(): Promise<void> {
  try {
    await caches.delete(CACHE_3D);
  } catch {
    // Navegador sem Cache Storage.
  }
  writeUsage({});
}
