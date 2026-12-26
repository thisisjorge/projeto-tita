import { MOVIMENTOS, POR_TEMPO, VARIACOES } from '../data/catalogo.js';
import { substitutionCatalogId } from '../domain/workout/substitution.js';
import type { Sex } from './player/asset.js';

export type Body = Sex;

/** Onde estão os arquivos 3D. Ficam fora do repositório, em um site só de mídia. */
export const MEDIA_BASE = (
  (import.meta.env?.VITE_MIDIA_3D_URL as string | undefined) ||
  (import.meta.env?.DEV ? '/midia-3d' : 'https://tita-midia-3d.ejorgeotavares.workers.dev')
).replace(/\/$/, '');

const timed = new Set(POR_TEMPO);

/** Movimento 3D de um exercício do Titã, ou null quando não há modelo (como nos personalizados). */
export function motionOf(exerciseId: string): string | null {
  return MOVIMENTOS[substitutionCatalogId(exerciseId)] ?? null;
}

/** Nome da variação que o modelo mostra, quando não é exatamente este exercício. */
export function shownVariation(exerciseId: string): string | null {
  return VARIACOES[substitutionCatalogId(exerciseId)] ?? null;
}

export function isTimedExercise(exerciseId: string): boolean {
  return timed.has(substitutionCatalogId(exerciseId));
}

export function thumbnailUrl(motion: string, body: Body): string {
  return `/exercicios/${motion}-${body}.webp`;
}

const BODY_KEY = 'tita-corpo-3d';
const listeners = new Set<() => void>();
let body: Body | null = null;

export function readBody(): Body {
  if (!body) {
    try {
      body = localStorage.getItem(BODY_KEY) === 'female' ? 'female' : 'male';
    } catch {
      body = 'male';
    }
  }
  return body;
}

export function chooseBody(next: Body): void {
  body = next;
  try {
    localStorage.setItem(BODY_KEY, next);
  } catch {
    // Vale até recarregar.
  }
  listeners.forEach((notify) => notify());
}

export function subscribeBody(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
