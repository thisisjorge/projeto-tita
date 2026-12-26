/**
 * Everyday references for a year of lifted weight.
 * The screen always shows `kg` next to the count, so anyone can check the math.
 * Rounded typical values: P13 = 13 kg of gas + 15 kg tare; Fusca 1300 = 780 kg;
 * adult male African elephant = 6 t; Boeing 737-800 operating empty weight = 41.4 t;
 * adult blue whale = 120 t (adults range from about 100 to 150 t).
 */
export type WeightReferenceId = 'gas' | 'fusca' | 'elephant' | 'plane' | 'whale';

export interface WeightReference {
  readonly id: WeightReferenceId;
  readonly kg: number;
  readonly one: string;
  readonly many: string;
  /** Short plural, used on the button that switches the comparison. */
  readonly short: string;
}

export const WEIGHT_REFERENCES: readonly WeightReference[] = [
  {
    id: 'gas',
    kg: 28,
    one: 'botijão de gás cheio',
    many: 'botijões de gás cheios',
    short: 'botijões',
  },
  { id: 'fusca', kg: 780, one: 'Fusca', many: 'Fuscas', short: 'Fuscas' },
  {
    id: 'elephant',
    kg: 6_000,
    one: 'elefante-africano',
    many: 'elefantes-africanos',
    short: 'elefantes',
  },
  {
    id: 'plane',
    kg: 41_400,
    one: 'Boeing 737-800 vazio',
    many: 'Boeings 737-800 vazios',
    short: 'aviões',
  },
  { id: 'whale', kg: 120_000, one: 'baleia-azul', many: 'baleias-azuis', short: 'baleias' },
];

/** More than this is a wall of icons, not a comparison. */
const MAX_ITEMS = 60;

export interface WeightComparison {
  readonly reference: WeightReference;
  /** One decimal below 10, whole number from there on. */
  readonly count: number;
}

export function compareWeight(volumeKg: number, reference: WeightReference): WeightComparison {
  const exact = volumeKg / reference.kg;
  return { reference, count: exact < 9.95 ? Math.round(exact * 10) / 10 : Math.round(exact) };
}

/** Comparisons that fit the total, best one first: the largest object that fits at least twice. */
export function weightComparisons(volumeKg: number): WeightComparison[] {
  if (!(volumeKg > 0)) return [];
  const heaviest = WEIGHT_REFERENCES.at(-1);
  const fitting = WEIGHT_REFERENCES.map((reference) => compareWeight(volumeKg, reference)).filter(
    ({ reference, count }) => count >= 1 && (count <= MAX_ITEMS || reference === heaviest),
  );
  const best = fitting.filter(({ count }) => count >= 2).at(-1) ?? fitting[0];
  return best ? [best, ...fitting.filter((item) => item !== best).reverse()] : [];
}
