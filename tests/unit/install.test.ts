import { describe, expect, it } from 'vitest';
import { installWayFrom } from '../../src/platform/install.js';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

describe('como instalar em cada aparelho', () => {
  it('ensina o caminho do Compartilhar no iPhone e no iPad', () => {
    expect(installWayFrom(IPHONE, 5, false)).toBe('ios');
    expect(installWayFrom(MAC, 5, false)).toBe('ios');
  });
  it('instala com um toque no Android quando o navegador oferece', () => {
    expect(installWayFrom(ANDROID, 5, true)).toBe('prompt');
  });
  it('não oferece no Chrome que já tem o app nem no computador', () => {
    expect(installWayFrom(ANDROID, 5, false)).toBeNull();
    expect(installWayFrom(MAC, 0, true)).toBeNull();
  });
  it('ensina pelo menu no Firefox do Android', () => {
    expect(
      installWayFrom('Mozilla/5.0 (Android 15; Mobile; rv:140.0) Firefox/140.0', 5, false),
    ).toBe('android-menu');
  });
  it('manda abrir no navegador quem está dentro de outro app', () => {
    expect(installWayFrom(`${IPHONE} Instagram 390.0`, 5, false)).toBe('ios-embedded');
    expect(installWayFrom(ANDROID.replace('; K)', '; K; wv)'), 5, false)).toBe('android-embedded');
  });
});
