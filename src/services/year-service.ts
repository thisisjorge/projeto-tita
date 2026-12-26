import type { EntityId } from '../domain/common/types.js';
import type { WorkoutSnapshot } from '../domain/entities/workout-snapshot.js';
import {
  YEAR_PLAN_SCHEMA_VERSION,
  buildPlanProgress,
  buildYearReview,
  defaultPlanYear,
  defaultReviewYear,
  parseYearPlan,
  proposeYearPlan,
  yearsWithWorkouts,
  type PlanLift,
  type PlanProgress,
  type PlanProposal,
  type YearPlan,
  type YearReview,
} from '../domain/year/index.js';
import type { TitaDatabase } from '../repositories/interfaces/database.interface.js';
import { IdbExerciseRepository } from '../repositories/indexeddb/idb-exercise-repository.js';
import { IdbMetadataRepository } from '../repositories/indexeddb/idb-metadata-repository.js';
import { IdbWorkoutSnapshotRepository } from '../repositories/indexeddb/idb-workout-repository.js';
import { getAppDatabase } from './db-provider.js';

/** Lives in `metadata`, which is already part of every backup, restore and recovery snapshot. */
export const yearPlanKey = (year: number): string => `plan:year:${year}`;

export interface YearReviewResult {
  readonly review: YearReview;
  readonly years: readonly number[];
}

export interface YearPlanResult {
  readonly year: number;
  readonly progress: PlanProgress | null;
  readonly proposal: PlanProposal;
}

export interface YearHomeState {
  /** Present in December and January, when there is a year worth looking at. */
  readonly review: YearReview | null;
  readonly progress: PlanProgress | null;
  /** Year to offer a plan for, from November to January. */
  readonly offerPlanYear: number | null;
}

export class YearService {
  private readonly snapshots: IdbWorkoutSnapshotRepository;
  private readonly metadata: IdbMetadataRepository;
  private readonly exercises: IdbExerciseRepository;

  constructor(db: TitaDatabase = getAppDatabase()) {
    this.snapshots = new IdbWorkoutSnapshotRepository(db);
    this.metadata = new IdbMetadataRepository(db);
    this.exercises = new IdbExerciseRepository(db);
  }

  async getReview(year?: number, now = new Date()): Promise<YearReviewResult> {
    const [all, library] = await Promise.all([this.snapshots.getAll(), this.getLibrary()]);
    const years = yearsWithWorkouts(all, now);
    return {
      years,
      review: buildYearReview(all, year ?? defaultReviewYear(years, now), now, {
        muscleLookup: (id) => library.get(id)?.primaryMuscle,
      }),
    };
  }

  /** Without a year: the plan already running, or the one that makes sense to create now. */
  async getPlan(year?: number, now = new Date()): Promise<YearPlanResult> {
    const [all, library] = await Promise.all([this.snapshots.getAll(), this.getLibrary()]);
    const current = year ? null : await this.readPlan(now.getFullYear());
    const planYear = year ?? current?.year ?? defaultPlanYear(now);
    const plan = current ?? (await this.readPlan(planYear));
    return {
      year: planYear,
      progress: plan ? buildPlanProgress(plan, all, now) : null,
      proposal: proposeYearPlan(all, planYear, now, {
        stepOf: (id) => library.get(id)?.increment,
      }),
    };
  }

  async savePlan(
    input: { year: number; targetWorkouts: number; lifts: readonly PlanLift[] },
    now = new Date(),
  ): Promise<YearPlan> {
    const existing = await this.readPlan(input.year);
    const plan = parseYearPlan({
      ...input,
      schemaVersion: YEAR_PLAN_SCHEMA_VERSION,
      createdAt: existing?.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    });
    if (!plan) throw new Error('Plano inválido.');
    await this.metadata.set(yearPlanKey(plan.year), plan);
    return plan;
  }

  async deletePlan(year: number): Promise<void> {
    await this.metadata.delete(yearPlanKey(year));
  }

  async getHomeState(now = new Date()): Promise<YearHomeState> {
    const year = now.getFullYear();
    const all = await this.snapshots.getAll();
    const plan = (await this.readPlan(year)) ?? (await this.readPlan(year + 1));
    const month = now.getMonth();
    const hasWorkouts = all.length > 0;
    const planYear = defaultPlanYear(now);
    return {
      review: month === 11 || month === 0 ? this.recentReview(all, now) : null,
      progress: plan ? buildPlanProgress(plan, all, now) : null,
      offerPlanYear: !plan && hasWorkouts && (month >= 10 || month === 0) ? planYear : null,
    };
  }

  private recentReview(all: readonly WorkoutSnapshot[], now: Date): YearReview | null {
    const year = defaultReviewYear(yearsWithWorkouts(all, now), now);
    // In January, a year that has just begun has nothing to review yet.
    const expected = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
    if (year !== expected) return null;
    const review = buildYearReview(all, year, now);
    return review.workouts > 0 ? review : null;
  }

  private async readPlan(year: number): Promise<YearPlan | null> {
    return parseYearPlan(await this.metadata.get(yearPlanKey(year)));
  }

  private async getLibrary(): Promise<
    Map<EntityId, { primaryMuscle: string; increment?: number }>
  > {
    try {
      const all = await this.exercises.getAll(true);
      return new Map(all.map((exercise) => [exercise.id, exercise]));
    } catch {
      return new Map();
    }
  }
}
