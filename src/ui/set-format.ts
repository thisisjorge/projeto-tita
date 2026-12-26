import { isTimedExercise } from '../exercise-3d/media.js';

/** 90 segundos vira "1min30", 45 vira "45 s". */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes}min${String(rest).padStart(2, '0')}` : `${minutes} min`;
}

interface LoggedSet {
  readonly weight?: number;
  readonly reps?: number;
  readonly durationSeconds?: number;
}

/** O que foi feito em uma série, do jeito que se fala: "60 kg × 8", "12 reps", "45 s". */
export function formatSet(exerciseId: string, set: LoggedSet): string {
  const load = set.weight ? `${set.weight.toLocaleString('pt-BR')} kg` : '';
  const seconds = isTimedExercise(exerciseId)
    ? set.durationSeconds || set.reps
    : set.reps
      ? undefined
      : set.durationSeconds;
  if (seconds) return load ? `${load}, ${formatDuration(seconds)}` : formatDuration(seconds);
  return load ? `${load} × ${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
}
