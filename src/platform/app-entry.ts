import { isNativePlatform } from './platform-detector.js';

/**
 * O site público e o app dividem o endereço `/`. Dentro do APK, ou instalado na tela inicial,
 * a pessoa quer o treino, não a apresentação.
 */
export function opensInApp(): boolean {
  if (typeof window === 'undefined') return true;
  const { pathname } = window.location;
  return (
    pathname.startsWith('/app') ||
    pathname.startsWith('/v2') ||
    isNativePlatform() ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
  );
}
