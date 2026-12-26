import { describe, expect, it } from 'vitest';
import { DETALHES } from '../../src/data/detalhes-3d.js';
import { motionDetails } from '../../src/exercise-3d/details.js';
import { MISTAKE_TEXTS, mistakeText } from '../../src/exercise-3d/mistakes.js';

describe('textos dos erros comuns', () => {
  it('cada texto próprio aponta para um erro que o modelo mostra', () => {
    for (const [motion, texts] of Object.entries(MISTAKE_TEXTS)) {
      const ids = motionDetails(motion).mistakes.map((item) => item.id);
      for (const id of Object.keys(texts)) expect(ids, `${motion}: ${id}`).toContain(id);
    }
  });

  it('todo erro do pacote tem texto em frase inteira', () => {
    for (const motion of Object.keys(DETALHES)) {
      for (const item of motionDetails(motion).mistakes) {
        const { wrong, fix } = mistakeText(motion, item);
        for (const text of fix ? [wrong, fix] : [wrong])
          expect(text).toMatch(/^[A-ZÀ-Ú][^—–]{8,110}\.$/);
      }
    }
  });
});
