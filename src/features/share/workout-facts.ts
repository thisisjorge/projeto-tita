import { builtinExerciseName } from '../../data/builtin-display.js';
import type { ExerciseSet } from '../../domain/entities/exercise-set.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { isWorkingSet } from '../../domain/enums/set-type.js';
import { formatSet } from '../../ui/set-format.js';

export interface Fact {
  readonly value: string;
  readonly unit: string;
  readonly label: string;
}

export interface SheetLine {
  readonly exerciseId: string;
  readonly name: string;
  readonly sets: string;
  /** A série mais pesada, ou a mais longa quando não há carga. */
  readonly best: string;
}

export interface WorkoutFacts {
  readonly title: string;
  readonly date: string;
  readonly facts: readonly Fact[];
  readonly lines: readonly SheetLine[];
  /** Zero quando a pessoa escolhe não mostrar as cargas. */
  readonly volumeKg: number;
}

const integer = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

export function durationFact(ms: number): Fact | null {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return { value: String(minutes), unit: 'min', label: 'Tempo' };
  const rest = String(minutes % 60).padStart(2, '0');
  return { value: `${Math.floor(minutes / 60)}h${rest}`, unit: '', label: 'Tempo' };
}

const size = (set: ExerciseSet) =>
  (set.weight ?? 0) * 1e6 + (set.reps ?? 0) * 1e3 + (set.durationSeconds ?? 0);

/** O que vai para a imagem. Observações, dor e esforço anotados nunca entram. */
export function workoutFacts(snapshot: WorkoutSnapshot, showLoads = true): WorkoutFacts {
  const volumeKg = showLoads ? Math.round(snapshot.totalVolumeKg) : 0;
  const duration = durationFact(snapshot.activeDurationMs);
  const lines = snapshot.exercises.flatMap(({ exerciseId, exerciseName, sets }) => {
    const done = sets.filter((set) => set.completed);
    if (!done.length) return [];
    const working = done.filter((set) => isWorkingSet(set.type));
    const best = [...(working.length ? working : done)].sort((a, b) => size(b) - size(a))[0]!;
    return [
      {
        exerciseId,
        name: builtinExerciseName(exerciseId, exerciseName),
        sets: count(done.length, 'série', 'séries'),
        best: formatSet(exerciseId, {
          weight: showLoads ? best.weight : undefined,
          reps: best.reps,
          durationSeconds: best.durationSeconds,
        }),
      },
    ];
  });
  return {
    title: snapshot.title.trim() || 'Treino',
    date: new Date(snapshot.startedAt).toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
    facts: [
      ...(duration ? [duration] : []),
      { value: integer(snapshot.completedSetsCount), unit: '', label: 'Séries' },
      volumeKg > 0
        ? { value: integer(volumeKg), unit: 'kg', label: 'Carga somada' }
        : { value: integer(snapshot.totalReps), unit: '', label: 'Repetições' },
    ],
    lines,
    volumeKg,
  };
}
