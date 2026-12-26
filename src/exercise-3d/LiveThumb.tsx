import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ExerciseThumb } from './ExerciseThumb.js';
import { motionOf } from './media.js';

const Exercise3D = lazy(() => import('./Exercise3D.js'));

/**
 * Miniatura que ganha vida com o mouse parado em cima ou com o foco do teclado. Um modelo por vez,
 * e só quando a pessoa aponta: percorrer a lista não baixa nada.
 */
export function LiveThumb({ exerciseId, name }: { exerciseId: string; name: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const area = host.current?.closest('button');
    if (
      !area ||
      !motionOf(exerciseId) ||
      !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches
    )
      return;
    let timer = 0;
    const start = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLive(true), 250);
    };
    const stop = () => {
      window.clearTimeout(timer);
      setLive(false);
    };
    area.addEventListener('pointerenter', start);
    area.addEventListener('pointerleave', stop);
    area.addEventListener('focus', start);
    area.addEventListener('blur', stop);
    return () => {
      window.clearTimeout(timer);
      area.removeEventListener('pointerenter', start);
      area.removeEventListener('pointerleave', stop);
      area.removeEventListener('focus', start);
      area.removeEventListener('blur', stop);
    };
  }, [exerciseId]);
  const still = <ExerciseThumb exerciseId={exerciseId} />;
  return (
    <span ref={host} className="tita-live-thumb">
      {live ? (
        <Suspense fallback={still}>
          <Exercise3D exerciseId={exerciseId} name={name} stageOnly />
        </Suspense>
      ) : (
        still
      )}
    </span>
  );
}
