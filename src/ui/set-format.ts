import type { SetTechnique } from '../domain/entities/set-technique.js';
import { SetType } from '../domain/enums/set-type.js';
import { isTimedExercise } from '../exercise-3d/media.js';

/** 90 segundos vira "1min30", 45 vira "45 s". */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes}min${String(rest).padStart(2, '0')}` : `${minutes} min`;
}

export const formatKg = (kg: number): string => `${kg.toLocaleString('pt-BR')} kg`;

interface LoggedSet extends SetTechnique {
  readonly weight?: number;
  readonly reps?: number;
  readonly durationSeconds?: number;
}

/** O que foi feito em uma série, do jeito que se fala: "60 kg × 8", "12 reps", "45 s". */
export function formatSet(exerciseId: string, set: LoggedSet): string {
  const load = set.weight ? formatKg(set.weight) : '';
  const seconds = isTimedExercise(exerciseId)
    ? set.durationSeconds || set.reps
    : set.reps
      ? undefined
      : set.durationSeconds;
  if (seconds) return load ? `${load}, ${formatDuration(seconds)}` : formatDuration(seconds);
  const { cluster } = set;
  if (cluster && set.reps === cluster.blocks * cluster.reps) {
    return `${load ? `${load}, ` : ''}${cluster.blocks} blocos de ${cluster.reps}`;
  }
  const first = load ? `${load} × ${set.reps ?? 0}` : `${set.reps ?? 0} reps`;
  const drops = (set.drops ?? []).filter((drop) => drop.reps !== undefined);
  return [
    first,
    ...drops.map((drop) =>
      drop.weight ? `${drop.weight.toLocaleString('pt-BR')} × ${drop.reps}` : `${drop.reps} reps`,
    ),
  ].join(', ');
}

interface PlannedSet extends SetTechnique {
  readonly type: SetType;
  readonly reps?: number;
  readonly targetReps?: number;
  readonly minReps?: number;
  readonly maxReps?: number;
}

const times = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** O combinado para a série, sem a carga: "12 a 15 reps", "até a falha, 2 quedas". */
export function formatGoal(set: PlannedSet, timed = false): string {
  const { cluster, drops } = set;
  if (cluster)
    return `${cluster.blocks} blocos de ${cluster.reps}, ${cluster.restSeconds} s entre eles`;
  const fixed = set.targetReps ?? set.reps;
  const goal =
    set.type === SetType.FAILURE || set.type === SetType.AMRAP
      ? 'até a falha'
      : set.minReps && set.maxReps && set.minReps !== set.maxReps
        ? `${set.minReps} a ${set.maxReps} reps`
        : fixed && !timed
          ? `${fixed} reps`
          : '';
  if (!drops?.length) return goal;
  const known = drops.every((drop) => drop.reps && !drop.toFailure);
  return known && set.targetReps
    ? `drop set ${[set.targetReps, ...drops.map((drop) => drop.reps)].join(', ')}`
    : [goal, times(drops.length, 'queda de carga', 'quedas de carga')].filter(Boolean).join(', ');
}

/** Resumo de um exercício inteiro: "4 séries, até a falha". */
export function formatPlan(sets: readonly PlannedSet[], timed = false): string {
  const count = times(sets.length, 'série', 'séries');
  const goals = [...new Set(sets.map((set) => formatGoal(set, timed)).filter(Boolean))];
  if (goals.length === 0) return count;
  if (goals.length === 1) return `${count}, ${goals[0]}`;
  const reps = sets.map((set) => set.targetReps ?? set.reps);
  if (
    goals.length === sets.length &&
    reps.every(Boolean) &&
    sets.every((set) => set.type === SetType.NORMAL && !set.cluster && !set.drops)
  )
    return `${count}, ${reps.join(', ')} reps`;
  return `${count}, ${goals[0]}`;
}
