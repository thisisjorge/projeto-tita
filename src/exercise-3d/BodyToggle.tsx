import React from 'react';
import { useBody } from './ExerciseThumb.js';
import { chooseBody, type Body } from './media.js';

const BODIES: readonly [Body, string][] = [
  ['male', 'Homem'],
  ['female', 'Mulher'],
];

/** Vale para todas as telas e fica guardado no aparelho. */
export function BodyToggle() {
  const body = useBody();
  return (
    <div className="tita-segmented" role="group" aria-label="Corpo do modelo">
      {BODIES.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={body === id} onClick={() => chooseBody(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}
