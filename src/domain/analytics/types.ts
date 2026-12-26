import type { EntityId, ISODateTimeString } from '../common/types.js';
import type { PRCategory } from '../math/pr-detector.js';

export interface DateRangeFilter {
  readonly startDate?: ISODateTimeString;
  readonly endDate?: ISODateTimeString;
}

export interface GlobalProgressMetrics {
  readonly totalWorkouts: number;
  readonly totalVolumeKg: number;
  readonly totalReps: number;
  readonly totalSets: number;
  readonly totalActiveDurationMs: number;
  readonly averageDurationMinutes: number;
  readonly weeklyFrequency: number;
  readonly totalPRsCount: number;
}

export interface ExerciseProgressPoint {
  readonly snapshotId: EntityId;
  readonly workoutTitle: string;
  readonly date: ISODateTimeString;
  readonly maxWeightKg: number;
  readonly estimated1RM: number;
  readonly totalVolumeKg: number;
  readonly maxReps: number;
  readonly workingSetsCount: number;
  readonly isPR: boolean;
  readonly prCategories: readonly PRCategory[];
}

export interface ExercisePersonalBests {
  readonly exerciseId: EntityId;
  readonly exerciseName: string;
  readonly heaviestWeightKg: number;
  readonly heaviestWeightDate?: ISODateTimeString;
  readonly bestE1RMKg: number;
  readonly bestE1RMDate?: ISODateTimeString;
  readonly bestSetVolumeKg: number;
  readonly bestSetVolumeDate?: ISODateTimeString;
  readonly bestSessionVolumeKg: number;
  readonly bestSessionVolumeDate?: ISODateTimeString;
  readonly mostRepsAtWeight: {
    readonly weightKg: number;
    readonly reps: number;
    readonly date: ISODateTimeString;
  } | null;
}

export interface ExerciseProgressSummary {
  readonly exerciseId: EntityId;
  readonly exerciseName: string;
  readonly totalSessions: number;
  readonly firstSessionDate?: ISODateTimeString;
  readonly lastSessionDate?: ISODateTimeString;
  readonly personalBests: ExercisePersonalBests;
  readonly historyPoints: readonly ExerciseProgressPoint[];
}

export interface MonthlyWorkoutGroup {
  readonly monthKey: string; // e.g. "2026-09"
  readonly monthLabel: string; // e.g. "Setembro de 2026"
  readonly year: number;
  readonly month: number; // 1-12
  readonly snapshots: readonly import('../entities/workout-snapshot.js').WorkoutSnapshot[];
}

export interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface MuscleVolumeDistribution {
  readonly muscle: string;
  readonly sets: number;
  readonly volumeKg: number;
  readonly percentage: number;
}
