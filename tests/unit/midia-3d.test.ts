import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMIT_BYTES, fetch3D, storedBytes, toEvict } from '../../src/exercise-3d/store.js';

const saved = new Map<string, Response>();
const cache = {
  match: async (url: string) => saved.get(url)?.clone(),
  put: async (url: string, response: Response) => void saved.set(url, response),
  delete: async (url: string) => saved.delete(url),
};
const storage = new Map<string, string>();

describe('arquivos 3D guardados no aparelho', () => {
  beforeEach(() => {
    saved.clear();
    storage.clear();
    vi.stubGlobal('caches', { open: async () => cache });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('o que foi aberto uma vez abre de novo sem rede', async () => {
    const network = vi.fn(async () => new Response(new Uint8Array(500)));
    vi.stubGlobal('fetch', network);
    await fetch3D('https://midia/clips/a.bin');
    expect(storedBytes()).toBe(500);
    network.mockRejectedValue(new Error('sem rede'));
    const again = await fetch3D('https://midia/clips/a.bin');
    expect((await again.arrayBuffer()).byteLength).toBe(500);
    expect(network).toHaveBeenCalledTimes(1);
  });

  it('erro e página no lugar do arquivo nunca são guardados', async () => {
    const network = vi.fn(async () => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', network);
    await expect(fetch3D('https://midia/clips/b.bin')).rejects.toThrow('404');
    network.mockResolvedValue(
      new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
    );
    await expect(fetch3D('https://midia/clips/b.bin')).rejects.toThrow('inesperada');
    expect(saved.size).toBe(0);
  });

  it('acima do limite sai o que foi usado há mais tempo', () => {
    const half = LIMIT_BYTES / 2;
    expect(toEvict({ velho: [1, half], meio: [2, half], novo: [3, half] })).toEqual(['velho']);
    expect(toEvict({ a: [1, 10] })).toEqual([]);
  });
});
