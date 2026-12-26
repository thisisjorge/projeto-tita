import { describe, expect, it } from 'vitest';
import {
  buildPlanProgress,
  dayNumberOf,
  defaultPlanYear,
  parseYearPlan,
  proposeLiftTarget,
  proposeYearPlan,
  weeklySplit,
  type YearPlan,
} from '../../src/domain/year/index.js';
import { planSentence } from '../../src/features/year/PlanProgressSummary.js';
import { plausibleYear, workoutOn } from '../helpers/year-fixture.js';

const NOW = new Date(2026, 11, 26, 12);

const plan = (overrides: Partial<YearPlan> = {}): YearPlan => ({
  schemaVersion: 1,
  year: 2027,
  targetWorkouts: 156,
  lifts: [],
  createdAt: new Date(2026, 11, 26, 12).toISOString(),
  updatedAt: new Date(2026, 11, 26, 12).toISOString(),
  ...overrides,
});

describe('Proposta do plano', () => {
  it('parte da frequência real e sobe pouco', () => {
    const proposal = proposeYearPlan(plausibleYear(2026), 2027, NOW);
    expect(proposal.pace!.perWeek).toBeGreaterThan(2.5);
    expect(proposal.pace!.perWeek).toBeLessThan(3.3);
    const [keep, more, push] = proposal.options.map(({ targetWorkouts }) => targetWorkouts);
    expect(keep).toBe(Math.round((proposal.pace!.perWeek * 365) / 7));
    expect(more! / keep!).toBeCloseTo(1.1, 1);
    expect(push! / keep!).toBeCloseTo(1.2, 1);
    expect(proposal.suggested).toBe('MORE');
  });

  it('com pouco histórico não projeta um ano inteiro', () => {
    for (const snapshots of [[], [workoutOn('2026-12-22', { supino: [{ kg: 60 }] })]]) {
      const proposal = proposeYearPlan(snapshots, 2027, NOW);
      expect(proposal.pace).toBeNull();
      expect(proposal.options.map(({ targetWorkouts }) => targetWorkouts)).toEqual([52, 104, 156]);
      expect(proposal.lifts).toEqual([]);
    }
    // Seis treinos numa semana só também não dizem nada sobre o ano.
    const burst = [20, 21, 22, 23, 24, 25].map((day) => workoutOn(`2026-12-${day}`, {}));
    expect(proposeYearPlan(burst, 2027, NOW).pace).toBeNull();
  });

  it('semanas paradas entram na média', () => {
    const stopped = plausibleYear(2026, new Date(2026, 8, 25));
    const active = proposeYearPlan(plausibleYear(2026), 2027, NOW).pace!;
    expect(proposeYearPlan(stopped, 2027, NOW).pace!.perWeek).toBeLessThan(active.perWeek * 0.6);
  });

  it('quem já treina cinco vezes por semana recebe a sugestão de manter', () => {
    const daily = Array.from({ length: 60 }, (_, i) => new Date(2026, 9, 28 + i))
      .filter((date) => date.getDay() !== 0)
      .map((date) =>
        workoutOn(`${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`, {}),
      );
    const proposal = proposeYearPlan(daily, 2027, NOW);
    expect(proposal.pace!.perWeek).toBeGreaterThan(5);
    expect(proposal.suggested).toBe('KEEP');
    for (const { targetWorkouts } of proposal.options) {
      expect(targetWorkouts).toBeLessThanOrEqual(365);
    }
  });

  it('no meio do ano soma o que já foi feito com o que ainda cabe', () => {
    const now = new Date(2027, 6, 1);
    const proposal = proposeYearPlan(plausibleYear(2027, now), 2027, now);
    expect(proposal.done).toBeGreaterThan(60);
    expect(proposal.options[0]!.targetWorkouts).toBeGreaterThan(proposal.done);
    expect(proposal.options[0]!.targetWorkouts).toBeLessThan(170);
  });

  it('no último dia do ano ainda há uma opção válida', () => {
    const now = new Date(2027, 11, 31, 10);
    const proposal = proposeYearPlan(plausibleYear(2027, now), 2027, now);
    expect(proposal.options.length).toBeGreaterThan(0);
    expect(proposal.options.some(({ id }) => id === proposal.suggested)).toBe(true);
  });

  it('meta de carga: metade do ganho, teto de 10%, em passos do incremento', () => {
    expect(proposeLiftTarget(82.5, 22.5, 2.5, 0.1)).toBe(90);
    expect(proposeLiftTarget(100, 10, 5, 0.1)).toBe(105);
    expect(proposeLiftTarget(60, 0, 2.5, 0.1)).toBe(62.5);
    expect(proposeLiftTarget(60, -10, 2.5, 0.1)).toBe(62.5);
    expect(proposeLiftTarget(11, 4, 1, 0.1)).toBe(12);
  });

  it('usa o incremento da biblioteca, repetições sem carga e ignora máquina assistida', () => {
    const days = ['2026-10-05', '2026-11-02', '2026-12-07'];
    const snapshots = days.map((day, i) => ({
      ...workoutOn(day, {
        leg: [{ kg: 200 + i * 20 }],
        flexao: [{ reps: 10 + i * 2 }],
        barra: [{ kg: 40 - i * 5 }],
      }),
    }));
    const named = snapshots.map((snapshot) => ({
      ...snapshot,
      exercises: snapshot.exercises.map((exercise) =>
        exercise.exerciseId === 'barra'
          ? { ...exercise, exerciseName: 'Barra fixa assistida' }
          : exercise,
      ),
    }));
    const { lifts } = proposeYearPlan(named, 2027, NOW, {
      stepOf: (id) => (id === 'leg' ? 10 : undefined),
    });
    expect(lifts.map(({ exerciseId }) => exerciseId)).toEqual(['flexao', 'leg']);
    expect(lifts[0]).toMatchObject({ metric: 'REPS', start: 14, target: 16, step: 1 });
    expect(lifts[1]).toMatchObject({ metric: 'LOAD', start: 240, target: 260, step: 10 });
  });

  it('distribui o total em semanas inteiras', () => {
    for (const total of [1, 40, 52, 104, 165, 365]) {
      const { base, baseWeeks, heavier } = weeklySplit(total, 52);
      expect(base * baseWeeks + (base + 1) * heavier).toBe(total);
      expect(baseWeeks + heavier).toBe(52);
    }
  });

  it('de novembro em diante o plano é do ano seguinte', () => {
    expect(defaultPlanYear(new Date(2026, 9, 31))).toBe(2026);
    expect(defaultPlanYear(new Date(2026, 10, 1))).toBe(2027);
    expect(defaultPlanYear(new Date(2027, 0, 1))).toBe(2027);
  });
});

describe('Acompanhamento do plano', () => {
  it('antes de começar não cobra nada', () => {
    const progress = buildPlanProgress(plan(), plausibleYear(2026), NOW);
    expect(progress).toMatchObject({ status: 'UPCOMING', done: 0, daysUntilStart: 6 });
    expect(planSentence(progress)).toBe('Começa em 6 dias.');
  });

  it('no primeiro dia do ano ninguém está atrasado', () => {
    const progress = buildPlanProgress(plan(), [], new Date(2027, 0, 1, 8));
    expect(progress).toMatchObject({ status: 'RUNNING', done: 0, difference: 0 });
  });

  it('compara com um ritmo por igual', () => {
    const now = new Date(2027, 0, 29, 12);
    const days = (list: number[]) =>
      list.map((day) => workoutOn(`2027-01-${String(day).padStart(2, '0')}`, {}));
    // 28 dias completos de 365, com meta de 156: onze treinos esperados.
    const ahead = buildPlanProgress(
      plan(),
      days([2, 4, 6, 8, 11, 13, 15, 18, 20, 22, 25, 27, 28]),
      now,
    );
    expect(ahead).toMatchObject({ done: 13, difference: 2 });
    const behind = buildPlanProgress(plan(), days([4, 11, 18]), now);
    expect(behind.difference).toBe(-8);
    expect(planSentence(behind)).toContain('8 treinos atrás do ritmo da meta. Faltam 153');
  });

  it('plano criado no meio do ano começa a contar dali', () => {
    const created = new Date(2027, 2, 1, 9);
    const before = [4, 8, 12].map((day) =>
      workoutOn(`2027-01-${String(day).padStart(2, '0')}`, {}),
    );
    const progress = buildPlanProgress(
      plan({ createdAt: created.toISOString(), targetWorkouts: 100 }),
      before,
      created,
    );
    expect(progress).toMatchObject({ done: 3, difference: 0, status: 'RUNNING' });
  });

  it('registra o dia em que a meta foi alcançada e fecha o ano que passou', () => {
    const snapshots = ['2027-01-04', '2027-01-06', '2027-01-08'].map((day) => workoutOn(day, {}));
    const reached = buildPlanProgress(plan({ targetWorkouts: 2 }), snapshots, new Date(2027, 1, 1));
    expect(reached).toMatchObject({ status: 'REACHED', reachedDay: dayNumberOf(2027, 1, 6) });
    expect(planSentence(reached)).toBe('Meta alcançada em 6 de janeiro.');
    const closed = buildPlanProgress(plan(), snapshots, new Date(2028, 0, 3));
    expect(closed.status).toBe('CLOSED');
    expect(planSentence(closed)).toBe('2027 fechou com 3 de 156 treinos.');
  });

  it('acompanha a carga a partir do ponto de partida, sem passar de 100%', () => {
    const lift = {
      exerciseId: 'supino',
      exerciseName: 'Supino',
      metric: 'LOAD' as const,
      start: 80,
      target: 90,
      step: 2.5,
    };
    const at = (kg: number) =>
      buildPlanProgress(
        plan({ lifts: [lift] }),
        [
          workoutOn('2026-06-01', { supino: [{ kg: 95 }] }),
          workoutOn('2027-01-04', { supino: [{ kg }] }),
        ],
        new Date(2027, 1, 1),
      ).lifts[0]!;
    expect(at(70)).toMatchObject({ current: 80, fraction: 0, reachedDay: null });
    expect(at(85)).toMatchObject({ current: 85, fraction: 0.5 });
    expect(at(100)).toMatchObject({ fraction: 1, reachedDay: dayNumberOf(2027, 1, 4) });
  });
});

describe('Plano guardado', () => {
  it('lê de volta o que foi salvo e descarta o que não dá para usar', () => {
    expect(parseYearPlan(JSON.parse(JSON.stringify(plan())))).toEqual(plan());
    for (const bad of [
      null,
      'plano',
      [],
      {},
      { ...plan(), targetWorkouts: 0 },
      { ...plan(), targetWorkouts: 1.5 },
      { ...plan(), createdAt: 'ontem' },
      { ...plan(), schemaVersion: 2 },
    ]) {
      expect(parseYearPlan(bad)).toBeNull();
    }
    expect(parseYearPlan({ ...plan(), lifts: [{ exerciseId: 'x' }, null] })!.lifts).toEqual([]);
  });
});
