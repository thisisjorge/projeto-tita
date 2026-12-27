import { describe, expect, it } from 'vitest';
import { SetType } from '../../src/domain/enums/set-type.js';
import { titleLines } from '../../src/features/share/workout-card.js';
import { durationFact, workoutFacts } from '../../src/features/share/workout-facts.js';
import { workoutOn } from '../helpers/year-fixture.js';

const BENCH = '00000000-0000-4000-8000-000000000001';
const FLY = '00000000-0000-4000-8000-000000000003';

const workout = workoutOn(
  '2026-12-22',
  {
    [BENCH]: [
      { kg: 90, reps: 5, type: SetType.WARMUP },
      { kg: 60, reps: 12 },
      { kg: 80, reps: 8 },
      { kg: 80, reps: 6 },
      { kg: 100, reps: 1, completed: false },
    ],
    [FLY]: [{ kg: 20, reps: 12, completed: false }],
  },
  { title: 'Peito', notes: 'Ombro doendo' },
);

describe('cartão do treino', () => {
  it('mostra a melhor série feita e deixa de fora o que não foi feito', () => {
    const facts = workoutFacts(workout);
    expect(facts.title).toBe('Peito');
    expect(facts.date).toBe('terça-feira, 22 de dezembro');
    expect(facts.lines).toEqual([
      { exerciseId: BENCH, name: 'Supino reto com barra', sets: '4 séries', best: '80 kg × 8' },
    ]);
    expect(facts.facts.map((fact) => fact.label)).toEqual(['Tempo', 'Séries', 'Carga somada']);
  });

  it('esconde toda carga quando a pessoa pede', () => {
    const facts = workoutFacts(workout, false);
    expect(facts.volumeKg).toBe(0);
    expect(facts.lines[0]!.best).toBe('8 reps');
    expect(facts.facts.at(-1)!.label).toBe('Repetições');
    expect(JSON.stringify(facts)).not.toContain('kg');
  });

  it('nunca leva a observação do treino', () => {
    expect(JSON.stringify(workoutFacts(workout))).not.toContain('doendo');
  });

  it('escreve o tempo do jeito que se fala', () => {
    expect(durationFact(20_000)).toBeNull();
    expect(durationFact(45 * 60_000)).toMatchObject({ value: '45', unit: 'min' });
    expect(durationFact(63 * 60_000)).toMatchObject({ value: '1h03', unit: '' });
  });

  it('quebra o título comprido em duas linhas que cabem', () => {
    const measure = (text: string, size: number) => text.length * size * 0.45;
    expect(titleLines(measure, 'OMBRO', 900, 200, 64)).toEqual({ lines: ['OMBRO'], size: 200 });
    const long = titleLines(measure, 'COSTAS, BÍCEPS E ANTEBRAÇO PESADO', 900, 200, 64);
    expect(long.lines).toHaveLength(2);
    long.lines.forEach((line) => expect(measure(line, long.size)).toBeLessThanOrEqual(900));
    const single = titleLines(measure, 'SUPERCALIFRAGILISTICOEXPIALIDOSO', 900, 200, 64);
    expect(measure(single.lines[0]!, single.size)).toBeLessThanOrEqual(900.001);
  });
});
