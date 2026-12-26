import { dayNumber, mondayOf, weekdayIndex } from './year/calendar.js';
import { isOptionalRoutine, WEEKDAYS } from './weekday.js';
import type { Program } from './entities/program.js';
import type { Routine } from './entities/routine.js';

/**
 * Constância contada em semanas, nunca em dias seguidos: sábado e domingo livres não quebram nada
 * e o treino de quarta feito na quinta conta do mesmo jeito.
 *
 * Os nomes dos campos são os do módulo de contas, para a visão da dupla receber os dois lados
 * no mesmo formato.
 */
export interface DiaTreinado {
  /** AAAA-MM-DD no calendário de quem treinou. */
  readonly data: string;
  readonly rotina: string;
  readonly planejado: boolean;
}

export interface SemanaDeTreino {
  /** Segunda-feira. */
  readonly inicio: string;
  /** Dias diferentes com treino. Dois treinos no mesmo dia contam um. */
  readonly feitos: number;
  readonly planejados: number;
  readonly cumprida: boolean;
  readonly emAndamento: boolean;
}

export interface Constancia {
  readonly semana: SemanaDeTreino;
  /** Da mais antiga para a atual. */
  readonly semanas: readonly SemanaDeTreino[];
  /** Semanas cumpridas seguidas. A semana em andamento só entra depois de cumprida. */
  readonly sequencia: number;
  readonly melhorSequencia: number;
  /** Do mais recente para o mais antigo. */
  readonly dias: readonly DiaTreinado[];
}

export interface FinishedWorkout {
  readonly date: Date;
  readonly title: string;
}

export const isoDay = (day: number): string =>
  new Date(day * 86_400_000).toISOString().slice(0, 10);
export const dayOfIso = (iso: string): number =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Rotinas que valem agora: as do programa ativo ou, sem programa com dias, todas as que têm dia. */
export function currentPlan(
  routines: readonly Routine[],
  programs: readonly Program[],
): readonly Routine[] {
  const live = routines.filter((routine) => !routine.deletedAt);
  const active = programs.find((program) => program.active && !program.deletedAt);
  const ofProgram = active ? live.filter((routine) => routine.programId === active.id) : [];
  return ofProgram.some((routine) => routine.weekday)
    ? ofProgram
    : live.filter((routine) => routine.weekday);
}

export interface PlannedDay {
  /** 0 é segunda e 6 é domingo. */
  readonly weekday: number;
  /** Primeiro dia em que o plano valeu. Semanas anteriores não são cobradas por ele. */
  readonly since: number;
}

/** Rotina opcional não vira dia planejado. */
export function plannedDays(routines: readonly Routine[]): PlannedDay[] {
  const days = new Map<number, number>();
  for (const routine of routines) {
    if (!routine.weekday || isOptionalRoutine(routine)) continue;
    const weekday = WEEKDAYS.indexOf(routine.weekday);
    const since = dayNumber(new Date(routine.createdAt));
    days.set(weekday, Math.min(days.get(weekday) ?? Infinity, since));
  }
  return [...days].map(([weekday, since]) => ({ weekday, since }));
}

export const isPlanned = (day: number, plan: readonly PlannedDay[]): boolean =>
  plan.some(({ weekday, since }) => weekday === weekdayIndex(day) && day >= since);

export function buildConsistency(
  workouts: readonly FinishedWorkout[],
  plan: readonly PlannedDay[],
  now: Date,
): Constancia {
  const today = dayNumber(now);
  const done = workouts
    .map(({ date, title }) => ({ day: dayNumber(date), title }))
    .filter(({ day }) => Number.isFinite(day) && day <= today)
    .sort((a, b) => b.day - a.day);
  const first = done.at(-1)?.day ?? today;
  const byWeek = new Map<number, Set<number>>();
  for (const { day } of done) {
    const monday = mondayOf(day);
    byWeek.set(monday, (byWeek.get(monday) ?? new Set()).add(day));
  }

  const semanas: SemanaDeTreino[] = [];
  let streak = 0;
  let best = 0;
  for (let monday = mondayOf(first); monday <= mondayOf(today); monday += 7) {
    // Quem começou no meio da semana responde só pelos dias que ainda restavam nela.
    const planejados = [0, 1, 2, 3, 4, 5, 6].filter(
      (day) => monday + day >= first && isPlanned(monday + day, plan),
    ).length;
    const feitos = byWeek.get(monday)?.size ?? 0;
    const cumprida = planejados > 0 && feitos >= planejados;
    const emAndamento = monday === mondayOf(today);
    // Semana sem nada planejado é descanso: não soma nem quebra.
    if (cumprida) streak++;
    else if (planejados > 0 && !emAndamento) streak = 0;
    best = Math.max(best, streak);
    semanas.push({ inicio: isoDay(monday), feitos, planejados, cumprida, emAndamento });
  }
  return {
    semana: semanas.at(-1)!,
    semanas,
    sequencia: streak,
    melhorSequencia: best,
    dias: done.map(({ day, title }) => ({
      data: isoDay(day),
      rotina: title,
      planejado: isPlanned(day, plan),
    })),
  };
}
