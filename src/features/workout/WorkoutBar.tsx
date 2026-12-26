import React from 'react';
import { Button } from '../../ui/components/index.js';

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/** Barra fixa do treino: séries feitas ou, no descanso, o relógio. Tudo ao alcance do polegar. */
export function WorkoutBar({
  done,
  total,
  resting,
  timerPaused,
  remaining,
  restTotal,
  restLabel = 'Descanso',
  announcement,
  onAdd,
  onToggleTimer,
  onSkip,
  onFinalize,
}: {
  done: number;
  total: number;
  resting: boolean;
  timerPaused: boolean;
  remaining: number;
  restTotal: number;
  restLabel?: string;
  announcement: string;
  onAdd: (seconds: number) => void;
  onToggleTimer: () => void;
  onSkip: () => void;
  onFinalize: () => void;
}) {
  const progress = resting
    ? Math.min(1, Math.max(0, remaining / Math.max(1, restTotal)))
    : total
      ? done / total
      : 0;
  return (
    <div className="tita-workout-bar" data-resting={resting || undefined}>
      <span className="tita-workout-bar__track" aria-hidden="true">
        <i style={{ transform: `scaleX(${progress})` }} />
      </span>
      <div aria-live="polite" aria-atomic="true" className="sr-only" data-testid="timer-announcer">
        {announcement}
      </div>
      {resting ? (
        <div
          className="tita-workout-bar__rest"
          role="timer"
          aria-label={`Temporizador de descanso: ${clock(remaining)}`}
          data-testid="rest-timer-display"
        >
          <button
            type="button"
            className="tita-workout-bar__clock"
            onClick={onToggleTimer}
            aria-label={timerPaused ? 'Continuar descanso' : 'Pausar descanso'}
          >
            <strong>{clock(remaining)}</strong>
            <span>{timerPaused ? 'Pausado' : restLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => onAdd(-15)}
            aria-label="Diminuir 15 segundos do descanso"
          >
            −15
          </button>
          <button
            type="button"
            onClick={() => onAdd(15)}
            aria-label="Adicionar 15 segundos ao descanso"
          >
            +15
          </button>
          <button
            type="button"
            className="tita-workout-bar__skip"
            onClick={onSkip}
            aria-label="Pular descanso"
          >
            Pular
          </button>
        </div>
      ) : (
        <>
          <p>
            <strong key={done} data-testid="completed-sets-counter">
              {done} / {total}
            </strong>{' '}
            séries feitas
          </p>
          <Button onClick={onFinalize} data-testid="finalize-workout-button">
            Finalizar
          </Button>
        </>
      )}
    </div>
  );
}
