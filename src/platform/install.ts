import { Capacitor } from '@capacitor/core';

/** O Chrome só entrega este evento quando o app pode ser instalado e ainda não foi. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallWay =
  /** O navegador instala com um toque. */
  | 'prompt'
  /** iPhone e iPad: só pelo menu Compartilhar. */
  | 'ios'
  /** Android sem o convite do navegador, como o Firefox. */
  | 'android-menu'
  /** Navegador de dentro de outro app, que não instala nada. */
  | 'ios-embedded'
  | 'android-embedded';

const DISMISSED_KEY = 'tita-install-dismissed';
const REST_MS = 14 * 24 * 60 * 60 * 1000;

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Precisa rodar antes da primeira tela: o evento chega uma vez só, e cedo. */
export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    if (!installWayFrom(navigator.userAgent, navigator.maxTouchPoints, true)) return;
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installed = true;
    notify();
  });
}

export const subscribeInstall = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Como instalar neste navegador. Nulo no computador e onde não há o que oferecer. */
export function installWayFrom(
  userAgent: string,
  touchPoints: number,
  canPrompt: boolean,
): InstallWay | null {
  // O iPad se apresenta como Mac. A tela de toque entrega.
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  const android = /Android/.test(userAgent);
  if (!ios && !android) return null;
  if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp|TikTok|musical_ly|Line\//.test(userAgent))
    return ios ? 'ios-embedded' : 'android-embedded';
  if (ios) return 'ios';
  if (/; wv\)/.test(userAgent)) return 'android-embedded';
  if (canPrompt) return 'prompt';
  // Sem o evento, o Chrome já tem o app instalado ou não vai instalar. Só o Firefox ensina pelo menu.
  return /Firefox/.test(userAgent) ? 'android-menu' : null;
}

export function installWay(): InstallWay | null {
  const standalone =
    window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (installed || standalone || Capacitor.isNativePlatform()) return null;
  return installWayFrom(navigator.userAgent, navigator.maxTouchPoints, promptEvent !== null);
}

/** Abre a janela do navegador. O evento vale uma vez só. */
export async function promptInstall(): Promise<boolean> {
  const event = promptEvent;
  if (!event) return false;
  promptEvent = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') installed = true;
  notify();
  return outcome === 'accepted';
}

export function installDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY));
    return at > 0 && now - at < REST_MS;
  } catch {
    return false;
  }
}

export function dismissInstall(now = Date.now()): void {
  try {
    localStorage.setItem(DISMISSED_KEY, String(now));
  } catch {
    // Sem armazenamento, o aviso volta na próxima visita.
  }
}
