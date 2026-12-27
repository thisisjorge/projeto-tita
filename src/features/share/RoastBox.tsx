import React from 'react';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { Button } from '../../ui/components/index.js';
import { useRoast } from './roast.js';
import './share.css';

/** A zoeira no fim do treino, para quem tem isso ligado na conta. */
export const RoastBox: React.FC<{ readonly snapshot: WorkoutSnapshot }> = ({ snapshot }) => {
  const { enabled, text, busy, error, ask } = useRoast(snapshot);
  if (!enabled) return null;
  return (
    <section className="tita-roast" aria-label="Zoeira da IA" data-testid="roast-box">
      <div role="status">
        {text && <p>{text}</p>}
        {error && <p className="tita-roast__error">{error}</p>}
      </div>
      <Button variant="secondary" isLoading={busy} onClick={() => void ask()}>
        {text ? 'Manda outra' : 'Zoar meu treino'}
      </Button>
    </section>
  );
};
