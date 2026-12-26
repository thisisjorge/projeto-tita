import { dayParts } from '../../domain/year/index.js';

export const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export const WEEKDAY_NAMES = [
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
  'domingo',
] as const;

export const number = (value: number, digits = 0): string =>
  value.toLocaleString('pt-BR', { maximumFractionDigits: digits });

export const plural = (count: number, one: string, many: string): string =>
  `${number(count)} ${count === 1 ? one : many}`;

/** "5 de janeiro", "1º de março" */
export function dayLabel(day: number): string {
  const parts = dayParts(day);
  return `${parts.day === 1 ? '1º' : parts.day} de ${MONTHS[parts.month - 1]}`;
}

/** Whole hours, or minutes while the total is still under two hours. */
export function durationParts(ms: number): { value: string; unit: string } | null {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return null;
  if (minutes < 120) return { value: number(minutes), unit: minutes === 1 ? 'minuto' : 'minutos' };
  return { value: number(Math.round(minutes / 60)), unit: 'horas' };
}

/** "28 kg", "41,4 toneladas" */
export const weightLabel = (kg: number): string =>
  kg < 1000 ? `${number(kg)} kg` : `${number(kg / 1000, 1)} toneladas`;
