import type { EntityId, ISODateTimeString } from '../common/types.js';
import type { WorkoutSnapshot } from '../entities/workout-snapshot.js';
import { isWorkingSet } from '../enums/set-type.js';
import { dayNumber, yearCalendar } from './calendar.js';
import { countByWeek, datedWorkouts, type DatedWorkout } from './year-review.js';

export const YEAR_PLAN_SCHEMA_VERSION = 1;
/** History considered for the current pace and for the starting loads. */
export const PLAN_WINDOW_DAYS = 182;
export const MAX_PLAN_LIFTS = 4;
/** Fewer workouts or a shorter span than this says little about a whole year. */
const MIN_WORKOUTS = 6;
const MIN_SPAN_DAYS = 28;
const MIN_LIFT_SESSIONS = 3;
const DEFAULT_STEP_KG = 2.5;
const MAX_TARGET = 2_000;

/** LOAD in kg; REPS for exercises recorded without load. */
export type PlanLiftMetric = 'LOAD' | 'REPS';

export interface PlanLift {
  readonly exerciseId: EntityId;
  readonly exerciseName: string;
  readonly metric: PlanLiftMetric;
  readonly start: number;
  readonly target: number;
  readonly step: number;
}

/** One plan per calendar year, stored in the `metadata` store. */
export interface YearPlan {
  readonly schemaVersion: number;
  readonly year: number;
  readonly targetWorkouts: number;
  readonly lifts: readonly PlanLift[];
  readonly createdAt: ISODateTimeString;
  readonly updatedAt: ISODateTimeString;
}

export interface PlanPace {
  readonly workouts: number;
  readonly days: number;
  readonly perWeek: number;
}

export type PlanOptionId = 'KEEP' | 'MORE' | 'PUSH';

export interface PlanOption {
  readonly id: PlanOptionId;
  readonly targetWorkouts: number;
}

export interface PlanProposal {
  readonly year: number;
  /** Null when the history is too short to project a year. */
  readonly pace: PlanPace | null;
  /** Workouts already saved in the plan's year. */
  readonly done: number;
  readonly maxWorkouts: number;
  readonly options: readonly PlanOption[];
  readonly suggested: PlanOptionId;
  readonly lifts: readonly PlanLift[];
}

export interface PlanProposalOptions {
  /** Smallest load increment per exercise, from the library. */
  readonly stepOf?: (exerciseId: EntityId) => number | undefined;
}

/** In November and December the next plan is for the year ahead. */
export function defaultPlanYear(now: Date): number {
  return now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();
}

/** Assisted machines count backwards: less load is more progress. */
const isAssisted = (name: string) => /assistid|graviton/i.test(name);

interface LiftSession {
  readonly day: number;
  readonly kg: number;
  readonly reps: number;
}

function liftSessions(workouts: readonly DatedWorkout[]) {
  const lifts = new Map<EntityId, { name: string; sessions: LiftSession[] }>();
  for (const { day, snapshot } of workouts) {
    const best = new Map<EntityId, { name: string; kg: number; reps: number }>();
    for (const exercise of snapshot.exercises ?? []) {
      for (const set of exercise.sets ?? []) {
        const reps = set.reps ?? 0;
        if (!set.completed || !isWorkingSet(set.type) || !(reps > 0)) continue;
        const entry = best.get(exercise.exerciseId) ?? {
          name: exercise.exerciseName,
          kg: 0,
          reps: 0,
        };
        entry.kg = Math.max(entry.kg, set.weight ?? 0);
        entry.reps = Math.max(entry.reps, reps);
        best.set(exercise.exerciseId, entry);
      }
    }
    for (const [id, { name, kg, reps }] of best) {
      const lift = lifts.get(id) ?? { name, sessions: [] };
      lift.name = name;
      lift.sessions.push({ day, kg, reps });
      lifts.set(id, lift);
    }
  }
  return lifts;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Target = current best + half of what the person gained in the last 12 months,
 * capped at 10% (20% for reps) and rounded down to the exercise increment.
 * Never less than one increment.
 */
export function proposeLiftTarget(start: number, gain: number, step: number, cap: number): number {
  const room = Math.min(Math.max(0, gain) / 2, start * cap);
  return round(start + Math.max(1, Math.floor(room / step + 1e-9)) * step);
}

function proposeLifts(
  workouts: readonly DatedWorkout[],
  today: number,
  stepOf: PlanProposalOptions['stepOf'],
): PlanLift[] {
  const lastYear = workouts.filter(({ day }) => day > today - 365);
  return [...liftSessions(lastYear)]
    .map(([exerciseId, { name, sessions }]) => ({
      exerciseId,
      name,
      sessions,
      recent: sessions.filter(({ day }) => day > today - PLAN_WINDOW_DAYS),
    }))
    .filter(({ name, recent }) => recent.length >= MIN_LIFT_SESSIONS && !isAssisted(name))
    .sort((a, b) => b.recent.length - a.recent.length || a.exerciseId.localeCompare(b.exerciseId))
    .slice(0, MAX_PLAN_LIFTS)
    .map(({ exerciseId, name, sessions, recent }): PlanLift => {
      const loaded = recent.some(({ kg }) => kg > 0);
      const values = (list: readonly LiftSession[]) =>
        list.map(({ kg, reps }) => (loaded ? kg : reps)).filter((value) => value > 0);
      const start = Math.max(...values(recent));
      const gain = start - values(sessions)[0]!;
      const libraryStep = stepOf?.(exerciseId);
      const step = loaded ? (libraryStep && libraryStep > 0 ? libraryStep : DEFAULT_STEP_KG) : 1;
      return {
        exerciseId,
        exerciseName: name,
        metric: loaded ? 'LOAD' : 'REPS',
        start,
        target: proposeLiftTarget(start, gain, step, loaded ? 0.1 : 0.2),
        step,
      };
    });
}

/** Turns saved history into three frequency targets and a few lifts to follow. */
export function proposeYearPlan(
  snapshots: readonly WorkoutSnapshot[],
  year: number,
  now: Date,
  options: PlanProposalOptions = {},
): PlanProposal {
  const today = dayNumber(now);
  const { firstDay, lastDay } = yearCalendar(year);
  const workouts = datedWorkouts(snapshots, now);
  const done = workouts.filter(({ day }) => day >= firstDay && day <= lastDay).length;
  const daysLeft = Math.max(0, lastDay - Math.max(firstDay, today) + 1);
  const weeksLeft = daysLeft / 7;
  const maxWorkouts = done + daysLeft;

  // Idle weeks inside the window count, otherwise the pace would look better than it was.
  const since = Math.max(today - PLAN_WINDOW_DAYS + 1, workouts[0]?.day ?? today);
  const recent = workouts.filter(({ day }) => day >= since);
  const days = today - since + 1;
  const pace: PlanPace | null =
    recent.length >= MIN_WORKOUTS && days >= MIN_SPAN_DAYS
      ? { workouts: recent.length, days, perWeek: (recent.length / days) * 7 }
      : null;

  const rates = pace ? [pace.perWeek, pace.perWeek * 1.1, pace.perWeek * 1.2] : [1, 2, 3];
  const ids: readonly PlanOptionId[] = ['KEEP', 'MORE', 'PUSH'];
  const totals: number[] = [];
  for (const rate of rates) {
    const total = Math.max(done + Math.round(rate * weeksLeft), (totals.at(-1) ?? 0) + 1);
    totals.push(total);
  }
  const plans = ids
    .map((id, index) => ({ id, targetWorkouts: totals[index]! }))
    .filter(({ targetWorkouts }) => targetWorkouts <= Math.max(1, maxWorkouts));
  const keep: PlanOption = { id: 'KEEP', targetWorkouts: Math.max(1, maxWorkouts) };
  const available = plans.length > 0 ? plans : [keep];

  return {
    year,
    pace,
    done,
    maxWorkouts: Math.max(1, maxWorkouts),
    options: available,
    // Whoever already trains 5 times a week does not need a bigger number.
    suggested:
      (pace?.perWeek ?? 0) >= 5 || !available.some(({ id }) => id === 'MORE') ? 'KEEP' : 'MORE',
    lifts: proposeLifts(workouts, today, options.stepOf),
  };
}

/** "3 per week in 43 weeks and 4 in the other 9": the total laid out over 52 weeks. */
export function weeklySplit(workouts: number, weeks: number) {
  const base = Math.floor(workouts / weeks);
  const heavier = workouts - base * weeks;
  return { base, baseWeeks: weeks - heavier, heavier };
}

export type PlanStatus = 'UPCOMING' | 'RUNNING' | 'REACHED' | 'CLOSED';

export interface PlanLiftProgress extends PlanLift {
  readonly current: number;
  /** 0 to 1, from start to target. */
  readonly fraction: number;
  readonly reachedDay: number | null;
}

export interface PlanProgress {
  readonly plan: YearPlan;
  readonly status: PlanStatus;
  readonly done: number;
  readonly remaining: number;
  readonly daysUntilStart: number;
  /** Workouts ahead (+) or behind (-) an even pace. */
  readonly difference: number;
  /** Average per week needed from today on. Null when the plan is not running. */
  readonly neededPerWeek: number | null;
  readonly reachedDay: number | null;
  readonly weeks: readonly number[];
  /** An even layout of the target over the weeks still to come. Zero elsewhere. */
  readonly plannedWeeks: readonly number[];
  readonly lifts: readonly PlanLiftProgress[];
}

export function buildPlanProgress(
  plan: YearPlan,
  snapshots: readonly WorkoutSnapshot[],
  now: Date,
): PlanProgress {
  const { firstDay, lastDay } = yearCalendar(plan.year);
  const today = dayNumber(now);
  const created = dayNumber(new Date(plan.createdAt));
  const known = datedWorkouts(snapshots, now).filter(({ day }) => day <= lastDay);
  const inYear = known.filter(({ day }) => day >= firstDay);
  const done = inYear.length;
  const remaining = Math.max(0, plan.targetWorkouts - done);
  const status: PlanStatus =
    today < firstDay
      ? 'UPCOMING'
      : remaining === 0
        ? 'REACHED'
        : today > lastDay
          ? 'CLOSED'
          : 'RUNNING';

  // A plan made in March is measured from March: what was done before is already in.
  const paceStart = Math.min(lastDay, Math.max(firstDay, created));
  const before = inYear.filter(({ day }) => day < paceStart).length;
  // Today still has time for a workout, so only full days are expected.
  const elapsed = Math.min(1, Math.max(0, today - paceStart) / (lastDay - paceStart + 1));
  const expected = before + Math.floor(Math.max(0, plan.targetWorkouts - before) * elapsed);

  const liftWindow = liftSessions(known.filter(({ day }) => day >= Math.min(firstDay, created)));
  const lifts = plan.lifts.map((lift): PlanLiftProgress => {
    let current = lift.start;
    let reachedDay: number | null = null;
    for (const { day, kg, reps } of liftWindow.get(lift.exerciseId)?.sessions ?? []) {
      const value = lift.metric === 'LOAD' ? kg : reps;
      current = Math.max(current, value);
      if (reachedDay === null && value >= lift.target) reachedDay = day;
    }
    const fraction = (current - lift.start) / (lift.target - lift.start);
    return { ...lift, current, fraction: Math.min(1, Math.max(0, fraction)), reachedDay };
  });

  const weeks = countByWeek(inYear, plan.year);
  const thisWeek = Math.floor(
    (Math.max(today, firstDay) - yearCalendar(plan.year).firstMonday) / 7,
  );
  const open = status === 'UPCOMING' || status === 'RUNNING';
  const usual = Math.max(1, Math.round((plan.targetWorkouts / 365) * 7));

  return {
    plan,
    status,
    done,
    remaining,
    daysUntilStart: Math.max(0, firstDay - today),
    difference: status === 'RUNNING' ? done - expected : 0,
    neededPerWeek: status === 'RUNNING' ? remaining / ((lastDay - today + 1) / 7) : null,
    reachedDay: inYear[plan.targetWorkouts - 1]?.day ?? null,
    weeks,
    plannedWeeks: weeks.map((count, week) => (open && week >= thisWeek && count === 0 ? usual : 0)),
    lifts,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPositive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_TARGET;

function parseLift(value: unknown): PlanLift | null {
  if (!isRecord(value)) return null;
  const { exerciseId, exerciseName, metric, start, target, step } = value;
  if (typeof exerciseId !== 'string' || typeof exerciseName !== 'string') return null;
  if (metric !== 'LOAD' && metric !== 'REPS') return null;
  if (!isPositive(start) || !isPositive(target) || !isPositive(step) || target <= start) {
    return null;
  }
  return { exerciseId, exerciseName, metric, start, target, step };
}

/** Reads a stored or imported plan. Anything unusable becomes "no plan", never a crash. */
export function parseYearPlan(value: unknown): YearPlan | null {
  if (!isRecord(value)) return null;
  const { schemaVersion, year, targetWorkouts, lifts, createdAt, updatedAt } = value;
  if (typeof schemaVersion !== 'number' || schemaVersion > YEAR_PLAN_SCHEMA_VERSION) return null;
  if (!Number.isInteger(year) || !Number.isInteger(targetWorkouts)) return null;
  if (!isPositive(targetWorkouts) || typeof createdAt !== 'string') return null;
  if (Number.isNaN(Date.parse(createdAt))) return null;
  return {
    schemaVersion,
    year: year as number,
    targetWorkouts,
    lifts: (Array.isArray(lifts) ? lifts : [])
      .map(parseLift)
      .filter((lift): lift is PlanLift => lift !== null),
    createdAt,
    updatedAt: typeof updatedAt === 'string' ? updatedAt : createdAt,
  };
}
