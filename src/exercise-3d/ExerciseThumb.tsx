import React, { useState, useSyncExternalStore } from 'react';
import { DumbbellIcon } from '../ui/components/icons.js';
import { motionOf, readBody, subscribeBody, thumbnailUrl, type Body } from './media.js';
import './exercise-3d.css';

export function useBody(): Body {
  return useSyncExternalStore(subscribeBody, readBody, () => 'male');
}

/** Miniatura do exercício. Sem modelo (personalizados), mostra um símbolo neutro. */
export function ExerciseThumb({
  exerciseId,
  className = '',
  eager = false,
}: {
  exerciseId: string;
  className?: string;
  eager?: boolean;
}) {
  const body = useBody();
  const motion = motionOf(exerciseId);
  const [failed, setFailed] = useState('');
  const source = motion ? thumbnailUrl(motion, body) : '';
  if (!source || failed === source)
    return (
      <span className={`tita-thumb tita-thumb--empty ${className}`} aria-hidden="true">
        <DumbbellIcon size={24} />
      </span>
    );
  return (
    <img
      className={`tita-thumb ${className}`}
      src={source}
      alt=""
      width={400}
      height={300}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(source)}
    />
  );
}
