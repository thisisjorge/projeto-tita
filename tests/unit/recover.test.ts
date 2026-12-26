import { beforeEach, describe, expect, it, vi } from 'vitest';
import { missingModule, recoverFrom } from '../../src/ui/recover.js';

const FILE = 'https://exemplo.com/assets/Landing-abc.js';
const chrome = new TypeError(`Failed to fetch dynamically imported module: ${FILE}`);

describe('recuperação de arquivo que faltou', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({}));
  });

  it('reconhece a mensagem de cada navegador e ignora os outros erros', () => {
    expect(missingModule(chrome)).toBe(FILE);
    expect(missingModule(new TypeError(`error loading dynamically imported module: ${FILE}`))).toBe(
      FILE,
    );
    expect(missingModule(new TypeError('Importing a module script failed.'))).toBe('');
    expect(missingModule(new Error('x is undefined'))).toBeNull();
  });

  it('busca sem cache, recarrega uma vez e não fica em círculo', async () => {
    const reload = vi.fn();
    expect(await recoverFrom(chrome, reload)).toBe(true);
    expect(fetch).toHaveBeenCalledWith(FILE, { cache: 'reload' });
    expect(await recoverFrom(chrome, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
