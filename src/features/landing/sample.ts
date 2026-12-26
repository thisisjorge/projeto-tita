import { mondayOf } from '../../domain/year/calendar.js';
import { isoDay } from '../../domain/consistency.js';
import { calcularConstancia, type Constancia } from '../../sync/constancia.js';

/** Dias inventados para mostrar a tela de constância a quem ainda não treinou aqui. */
export function sampleConsistency(
  today: number,
  days: readonly number[],
  names: readonly string[],
  missed: readonly number[],
): Constancia {
  const workouts = [];
  for (let day = mondayOf(today) - 28; day <= today; day++) {
    const index = days.indexOf(day - mondayOf(day));
    if (index < 0 || missed.includes(today - day)) continue;
    workouts.push({
      inicio: `${isoDay(day)}T12:00:00Z`,
      titulo: names[index % names.length]!,
      duracaoMs: 3_600_000,
    });
  }
  return calcularConstancia(
    workouts,
    { fuso: 'UTC', manual: true, versoes: [{ desde: '0001-01-01', dias: days }] },
    new Date(`${isoDay(today)}T23:00:00Z`),
  );
}
