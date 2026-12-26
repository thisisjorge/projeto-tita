import type { EntityId } from '../common/types.js';
import type { WorkoutSnapshot } from '../entities/workout-snapshot.js';
import type { MuscleVolumeDistribution } from '../analytics/types.js';
import {
  computeMuscleDistribution,
  type MuscleLookupFn,
} from '../analytics/muscle-distribution.js';
import { isWorkingSet } from '../enums/set-type.js';
import { dayNumber, dayParts, weekdayIndex, yearCalendar } from './calendar.js';

/** A workout with a readable completion date, placed on the local calendar. */
export interface DatedWorkout {
  readonly day: number;
  readonly time: number;
  readonly snapshot: WorkoutSnapshot;
}

export interface LiftRecord {
  readonly exerciseId: EntityId;
  readonly exerciseName: string;
  /** Best load before the year. Without earlier history, best load of the first session. */
  readonly fromKg: number;
  readonly toKg: number;
  readonly gainPercent: number;
  /** Day of the session that reached `toKg`. */
  readonly day: number;
}

export interface FavoriteExercise {
  readonly exerciseId: EntityId;
  readonly exerciseName: string;
  readonly sessions: number;
  readonly sets: number;
  /** Heaviest working set per session, oldest first. Empty for unloaded exercises. */
  readonly loads: readonly number[];
}

export interface WeekStreak {
  readonly startWeek: number;
  readonly length: number;
  readonly fromDay: number;
  readonly toDay: number;
}

export interface YearReview {
  readonly year: number;
  /** True while the year has days left. */
  readonly ongoing: boolean;
  readonly firstDay: number | null;
  readonly lastDay: number | null;
  readonly workouts: number;
  readonly durationMs: number;
  readonly workingSets: number;
  readonly reps: number;
  readonly volumeKg: number;
  /** Some working sets have no load, so they are not part of `volumeKg`. */
  readonly hasUnloadedSets: boolean;
  /** Workouts per month, January first. */
  readonly months: readonly number[];
  /** 0-11. One month or a tie of two; empty when there is nothing to single out. */
  readonly topMonths: readonly number[];
  /** Workouts per Monday to Sunday week that touches the year. */
  readonly weeks: readonly number[];
  readonly activeWeeks: number;
  /** Weeks from the first workout until today, or until December 31st. */
  readonly weeksSinceFirst: number;
  readonly streak: WeekStreak | null;
  /** 0 = Monday. Null when there is no clear winner. */
  readonly topWeekday: { readonly index: number; readonly workouts: number } | null;
  /** Sessions that beat the best load recorded so far for an exercise. */
  readonly loadRecords: number;
  readonly topLifts: readonly LiftRecord[];
  readonly favorite: FavoriteExercise | null;
  readonly muscles: readonly MuscleVolumeDistribution[];
}

export interface YearReviewOptions {
  readonly muscleLookup?: MuscleLookupFn;
}

const finite = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** Valid workouts up to `now`, oldest first. Records with an unreadable date are skipped. */
export function datedWorkouts(snapshots: readonly WorkoutSnapshot[], now: Date): DatedWorkout[] {
  const today = dayNumber(now);
  return snapshots
    .map((snapshot) => {
      // Conta no dia em que o treino começou, como na Constância.
      const date = new Date(snapshot.startedAt);
      return { day: dayNumber(date), time: date.getTime(), snapshot };
    })
    .filter(({ day }) => Number.isFinite(day) && day <= today)
    .sort((a, b) => a.time - b.time || a.snapshot.id.localeCompare(b.snapshot.id));
}

export function countByWeek(workouts: readonly DatedWorkout[], year: number): number[] {
  const calendar = yearCalendar(year);
  const weeks = Array<number>(calendar.weekCount).fill(0);
  for (const { day } of workouts) {
    if (day < calendar.firstDay || day > calendar.lastDay) continue;
    weeks[Math.floor((day - calendar.firstMonday) / 7)]!++;
  }
  return weeks;
}

/** Years that have at least one workout, newest first. */
export function yearsWithWorkouts(snapshots: readonly WorkoutSnapshot[], now: Date): number[] {
  const years = new Set(datedWorkouts(snapshots, now).map(({ day }) => dayParts(day).year));
  return [...years].sort((a, b) => b - a);
}

/** In January the review is still about the year that just ended, if it had workouts. */
export function defaultReviewYear(years: readonly number[], now: Date): number {
  const current = now.getFullYear();
  if (now.getMonth() === 0 && years.includes(current - 1)) return current - 1;
  return years.includes(current) ? current : (years[0] ?? current);
}

function onlyWinner(values: readonly number[]): number | null {
  const best = Math.max(...values);
  if (best <= 0 || values.filter((value) => value === best).length > 1) return null;
  return values.indexOf(best);
}

function longestStreak(weeks: readonly number[], year: number): WeekStreak | null {
  let best = { start: 0, length: 0 };
  let start = 0;
  weeks.forEach((count, index) => {
    if (count === 0) {
      start = index + 1;
      return;
    }
    const length = index - start + 1;
    // On a tie the most recent streak wins.
    if (length >= best.length) best = { start, length };
  });
  if (best.length === 0) return null;
  const { firstDay, lastDay, firstMonday } = yearCalendar(year);
  return {
    startWeek: best.start,
    length: best.length,
    fromDay: Math.max(firstDay, firstMonday + best.start * 7),
    toDay: Math.min(lastDay, firstMonday + (best.start + best.length) * 7 - 1),
  };
}

interface ExerciseHistory {
  name: string;
  beforeKg: number;
  runningKg: number;
  firstKg: number;
  yearBestKg: number;
  yearBestDay: number;
  sessions: number;
  sets: number;
  loads: number[];
}

/**
 * Everything the "year in training" screens show, derived from saved workouts only.
 * Pure: the clock comes in as `now`.
 */
export function buildYearReview(
  snapshots: readonly WorkoutSnapshot[],
  year: number,
  now: Date,
  options: YearReviewOptions = {},
): YearReview {
  const calendar = yearCalendar(year);
  const today = dayNumber(now);
  const known = datedWorkouts(snapshots, now).filter(({ day }) => day <= calendar.lastDay);
  const inYear = known.filter(({ day }) => day >= calendar.firstDay);

  const months = Array<number>(12).fill(0);
  const weekdays = Array<number>(7).fill(0);
  let durationMs = 0;
  let workingSets = 0;
  let reps = 0;
  let volumeKg = 0;
  let hasUnloadedSets = false;
  let loadRecords = 0;
  const exercises = new Map<EntityId, ExerciseHistory>();

  for (const { day, snapshot } of known) {
    const counts = day >= calendar.firstDay;
    if (counts) {
      months[dayParts(day).month - 1]!++;
      weekdays[weekdayIndex(day)]!++;
      durationMs += finite(snapshot.activeDurationMs);
      reps += finite(snapshot.totalReps);
      volumeKg += finite(snapshot.totalVolumeKg);
    }

    // The same exercise may fill two slots of one workout. It is still one session.
    const session = new Map<EntityId, { name: string; bestKg: number; sets: number }>();
    for (const exercise of snapshot.exercises ?? []) {
      const entry = session.get(exercise.exerciseId) ?? {
        name: exercise.exerciseName,
        bestKg: 0,
        sets: 0,
      };
      for (const set of exercise.sets ?? []) {
        if (!set.completed || !isWorkingSet(set.type)) continue;
        entry.sets++;
        const kg = finite(set.weight);
        const done = finite(set.reps);
        if (done > 0) entry.bestKg = Math.max(entry.bestKg, kg);
        if (counts && (kg === 0 || done === 0)) hasUnloadedSets = true;
      }
      session.set(exercise.exerciseId, entry);
    }

    for (const [id, { name, bestKg, sets }] of session) {
      if (sets === 0) continue;
      const history = exercises.get(id) ?? {
        name,
        beforeKg: 0,
        runningKg: 0,
        firstKg: 0,
        yearBestKg: 0,
        yearBestDay: day,
        sessions: 0,
        sets: 0,
        loads: [],
      };
      history.name = name;
      if (counts) {
        workingSets += sets;
        history.sessions++;
        history.sets += sets;
        if (bestKg > 0) {
          history.loads.push(bestKg);
          if (history.firstKg === 0) history.firstKg = bestKg;
          // The first load ever recorded is a starting point, not a record.
          if (history.runningKg > 0 && bestKg > history.runningKg) loadRecords++;
          if (bestKg > history.yearBestKg) {
            history.yearBestKg = bestKg;
            history.yearBestDay = day;
          }
        }
      } else {
        history.beforeKg = Math.max(history.beforeKg, bestKg);
      }
      history.runningKg = Math.max(history.runningKg, bestKg);
      exercises.set(id, history);
    }
  }

  const topLifts = [...exercises]
    .map(([exerciseId, history]): LiftRecord => {
      const fromKg = history.beforeKg || history.firstKg;
      return {
        exerciseId,
        exerciseName: history.name,
        fromKg,
        toKg: history.yearBestKg,
        gainPercent: fromKg > 0 ? ((history.yearBestKg - fromKg) / fromKg) * 100 : 0,
        day: history.yearBestDay,
      };
    })
    .filter(({ fromKg, toKg }) => fromKg > 0 && toKg > fromKg)
    .sort(
      (a, b) =>
        b.gainPercent - a.gainPercent ||
        b.toKg - a.toKg ||
        a.exerciseId.localeCompare(b.exerciseId),
    );

  // One session each is a tie between everything trained, not a favorite.
  const [favorite] = [...exercises]
    .filter(([, { sessions }]) => sessions > 1)
    .sort(
      ([idA, a], [idB, b]) => b.sessions - a.sessions || b.sets - a.sets || idA.localeCompare(idB),
    );

  const weeks = countByWeek(inYear, year);
  const firstDay = inYear[0]?.day ?? null;
  const weekOf = (day: number) => Math.floor((day - calendar.firstMonday) / 7);
  const fullest = Math.max(...months);
  const topMonths = months.flatMap((count, month) => (count === fullest ? [month] : []));
  const topWeekday = onlyWinner(weekdays);

  return {
    year,
    ongoing: today < calendar.lastDay,
    firstDay,
    lastDay: inYear.at(-1)?.day ?? null,
    workouts: inYear.length,
    durationMs,
    workingSets,
    reps,
    volumeKg: Math.round(volumeKg * 10) / 10,
    hasUnloadedSets,
    months,
    topMonths: months.filter(Boolean).length > 2 && topMonths.length <= 2 ? topMonths : [],
    weeks,
    activeWeeks: weeks.filter(Boolean).length,
    weeksSinceFirst:
      firstDay === null ? 0 : weekOf(Math.min(today, calendar.lastDay)) - weekOf(firstDay) + 1,
    streak: longestStreak(weeks, year),
    topWeekday:
      topWeekday !== null && weekdays.filter(Boolean).length > 1
        ? { index: topWeekday, workouts: weekdays[topWeekday]! }
        : null,
    loadRecords,
    topLifts,
    favorite: favorite
      ? {
          exerciseId: favorite[0],
          exerciseName: favorite[1].name,
          sessions: favorite[1].sessions,
          sets: favorite[1].sets,
          loads: favorite[1].loads,
        }
      : null,
    muscles: computeMuscleDistribution(
      inYear.map(({ snapshot }) => ({ ...snapshot, exercises: snapshot.exercises ?? [] })),
      options.muscleLookup,
    ).filter(({ muscle, sets }) => sets > 0 && muscle !== 'Geral' && muscle !== 'General'),
  };
}
