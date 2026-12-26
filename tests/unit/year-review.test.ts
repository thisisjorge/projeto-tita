import { describe, expect, it } from 'vitest';
import { SetType } from '../../src/domain/enums/set-type.js';
import {
  buildYearReview,
  dayNumberOf,
  defaultReviewYear,
  weightComparisons,
  yearCalendar,
  yearsWithWorkouts,
} from '../../src/domain/year/index.js';
import { ProgressEngine } from '../../src/domain/analytics/progress-engine.js';
import { availableScenes } from '../../src/features/year/scenes.js';
import { barPlates, iconGrid } from '../../src/features/year/geometry.js';
import { plausibleYear, workoutOn } from '../helpers/year-fixture.js';

const END = new Date(2026, 11, 26, 12);
const scenesOf = (review: ReturnType<typeof buildYearReview>) =>
  availableScenes(review, weightComparisons(review.volumeKg).length);

describe('Seu ano de treino', () => {
  it('ano vazio não tem cena nem número inventado', () => {
    const review = buildYearReview([], 2026, END);
    expect(review).toMatchObject({
      workouts: 0,
      volumeKg: 0,
      firstDay: null,
      streak: null,
      favorite: null,
      topMonths: [],
      weeksSinceFirst: 0,
    });
    expect(scenesOf(review)).toEqual([]);
  });

  it('um treino só não vira sequência, recorde nem exercício favorito', () => {
    const review = buildYearReview([workoutOn('2026-12-20', { supino: [{ kg: 60 }] })], 2026, END);
    expect(review).toMatchObject({
      workouts: 1,
      volumeKg: 600,
      activeWeeks: 1,
      loadRecords: 0,
      topLifts: [],
      favorite: null,
      topMonths: [],
      topWeekday: null,
    });
    expect(scenesOf(review)).toEqual(['opening', 'totals', 'weight', 'poster']);
  });

  it('soma como o resto do app: aquecimento e série não concluída ficam fora do peso', () => {
    const snapshots = [
      workoutOn('2026-03-02', {
        supino: [
          { kg: 20, type: SetType.WARMUP },
          { kg: 60, reps: 8 },
          { kg: 60, reps: 8, completed: false },
        ],
        prancha: [{ reps: 30 }],
      }),
    ];
    const review = buildYearReview(snapshots, 2026, END);
    expect(review.volumeKg).toBe(480);
    expect(review.volumeKg).toBe(ProgressEngine.calculateGlobalMetrics(snapshots).totalVolumeKg);
    expect(review.workingSets).toBe(2);
    expect(review.hasUnloadedSets).toBe(true);
  });

  it('respeita as bordas do ano no fuso do aparelho', () => {
    const late = workoutOn(
      '2026-12-31',
      { supino: [{ kg: 50 }] },
      {
        completedAt: new Date(2026, 11, 31, 23, 50).toISOString(),
      },
    );
    const early = workoutOn(
      '2027-01-01',
      { supino: [{ kg: 50 }] },
      {
        completedAt: new Date(2027, 0, 1, 0, 10).toISOString(),
      },
    );
    const now = new Date(2027, 0, 2);
    expect(buildYearReview([late, early], 2026, now)).toMatchObject({
      workouts: 1,
      ongoing: false,
      lastDay: dayNumberOf(2026, 12, 31),
    });
    expect(buildYearReview([late, early], 2027, now).workouts).toBe(1);
  });

  it('acha a maior sequência de semanas e conta as semanas desde o primeiro treino', () => {
    // Semanas de 5/jan, 12/jan, (19 parada), 26/jan, 2/fev e 9/fev.
    const days = ['01-05', '01-14', '01-26', '02-04', '02-15'];
    const review = buildYearReview(
      days.map((day) => workoutOn(`2026-${day}`, { supino: [{ kg: 50 }] })),
      2026,
      new Date(2026, 1, 20),
    );
    expect(review.activeWeeks).toBe(5);
    expect(review.weeksSinceFirst).toBe(7);
    expect(review.streak).toMatchObject({
      length: 3,
      fromDay: dayNumberOf(2026, 1, 26),
      toDay: dayNumberOf(2026, 2, 15),
    });
  });

  it('só chama de recorde o que passou de uma carga anterior, inclusive de outro ano', () => {
    const review = buildYearReview(
      [
        workoutOn('2025-11-03', { supino: [{ kg: 80 }] }),
        workoutOn('2026-01-05', { supino: [{ kg: 70 }], remada: [{ kg: 40 }] }),
        workoutOn('2026-02-02', { supino: [{ kg: 80 }], remada: [{ kg: 45 }] }),
        workoutOn('2026-03-02', { supino: [{ kg: 82.5 }], remada: [{ kg: 42.5 }] }),
      ],
      2026,
      END,
    );
    expect(review.loadRecords).toBe(2);
    expect(review.topLifts).toMatchObject([
      { exerciseId: 'remada', fromKg: 40, toKg: 45 },
      { exerciseId: 'supino', fromKg: 80, toKg: 82.5 },
    ]);
    expect(review.topLifts[0]!.gainPercent).toBeCloseTo(12.5);
  });

  it('o mesmo exercício duas vezes no treino é uma sessão só', () => {
    const workout = workoutOn('2026-03-02', { supino: [{ kg: 60 }] });
    const twice = { ...workout, exercises: [...workout.exercises, ...workout.exercises] };
    const review = buildYearReview(
      [twice, workoutOn('2026-03-09', { supino: [{ kg: 60 }] })],
      2026,
      END,
    );
    expect(review.favorite).toMatchObject({ exerciseId: 'supino', sessions: 2, sets: 3 });
  });

  it('empate não elege mês nem dia da semana', () => {
    const review = buildYearReview(
      [
        workoutOn('2026-03-02', { supino: [{ kg: 60 }] }),
        workoutOn('2026-04-07', { supino: [{ kg: 60 }] }),
      ],
      2026,
      END,
    );
    expect(review.topMonths).toEqual([]);
    expect(review.topWeekday).toBeNull();
  });

  it('dados antigos incompletos não derrubam a conta', () => {
    const broken = [
      { ...workoutOn('2026-03-02', {}), startedAt: 'sem data', completedAt: 'sem data' },
      { ...workoutOn('2026-03-03', {}), exercises: undefined, activeDurationMs: undefined },
      { ...workoutOn('2026-03-04', { supino: [{ kg: 60 }] }), totalVolumeKg: Number.NaN },
    ] as unknown as Parameters<typeof buildYearReview>[0];
    const review = buildYearReview(broken, 2026, END);
    expect(review.workouts).toBe(2);
    expect(review.volumeKg).toBe(0);
    expect(review.durationMs).toBe(3_600_000);
  });

  it('em janeiro o ano padrão ainda é o que acabou', () => {
    expect(defaultReviewYear([2027, 2026], new Date(2027, 0, 10))).toBe(2026);
    expect(defaultReviewYear([2027, 2026], new Date(2027, 1, 1))).toBe(2027);
    expect(defaultReviewYear([2024], new Date(2026, 5, 1))).toBe(2024);
    expect(defaultReviewYear([], new Date(2026, 5, 1))).toBe(2026);
  });

  it('um ano plausível fecha as contas entre si', () => {
    const snapshots = plausibleYear(2026);
    const review = buildYearReview(snapshots, 2026, END);
    const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
    expect(review.workouts).toBe(snapshots.length);
    expect(sum(review.months)).toBe(snapshots.length);
    expect(sum(review.weeks)).toBe(snapshots.length);
    expect(yearsWithWorkouts(snapshots, END)).toEqual([2026]);
    expect(scenesOf(review)).toHaveLength(7);
  });

  it('calendário cobre o ano inteiro, inclusive o bissexto de 54 semanas', () => {
    expect(yearCalendar(2026).weekCount).toBe(53);
    expect(yearCalendar(2027).weekCount).toBe(53);
    expect(yearCalendar(2012).weekCount).toBe(54);
  });
});

describe('Comparação de peso', () => {
  it('escolhe o maior objeto que cabe ao menos duas vezes', () => {
    const best = (kg: number) => {
      const item = weightComparisons(kg)[0];
      return item && [item.reference.id, item.count];
    };
    expect(best(0)).toBeUndefined();
    expect(best(20)).toBeUndefined();
    expect(best(28)).toEqual(['gas', 1]);
    expect(best(600)).toEqual(['gas', 21]);
    expect(best(1_560)).toEqual(['fusca', 2]);
    expect(best(40_000)).toEqual(['elephant', 6.7]);
    expect(best(214_000)).toEqual(['plane', 5.2]);
    expect(best(300_000)).toEqual(['whale', 2.5]);
  });

  it('a conta mostrada bate com o total, com erro de arredondamento pequeno', () => {
    for (let kg = 28; kg < 2_000_000; kg = Math.ceil(kg * 1.37)) {
      const options = weightComparisons(kg);
      expect(options.length).toBeGreaterThan(0);
      for (const { reference, count } of options) {
        expect(Math.abs(count * reference.kg - kg) / kg).toBeLessThan(0.051);
      }
    }
  });
});

describe('Desenho compartilhado entre tela e imagem', () => {
  it('uma anilha por semana com treino, sempre dentro da barra', () => {
    const plates = barPlates([0, 1, 3, 0, 9]);
    expect(plates.map(({ week }) => week)).toEqual([1, 2, 4]);
    for (const { x, y, width, height } of plates) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(1000);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + height).toBeLessThanOrEqual(200);
    }
  });

  it('os ícones cabem na caixa e o último mostra a fração', () => {
    for (const count of [1, 1.3, 5.2, 6.7, 21, 55, 60]) {
      const grid = iconGrid(count, 2.5, 340, 210, 7);
      expect(grid.items).toHaveLength(Math.ceil(count));
      expect(grid.items.reduce((sum, { fill }) => sum + fill, 0)).toBeCloseTo(count);
      for (const { x, y } of grid.items) {
        expect(x + grid.width).toBeLessThanOrEqual(340.001);
        expect(y + grid.height).toBeLessThanOrEqual(210.001);
      }
    }
  });
});
