import { DETALHES, ERROS, PARTES } from '../data/detalhes-3d.js';

export interface MuscleShare {
  readonly name: string;
  /** Uso em relação ao músculo mais usado, de 0 a 100. */
  readonly share: number;
}
export interface CommonMistake {
  readonly id: string;
  readonly region: string;
  readonly label: string;
}
export interface MotionDetails {
  readonly muscles: readonly MuscleShare[];
  readonly mistakes: readonly CommonMistake[];
}

export function motionDetails(motion: string): MotionDetails {
  const [muscles, mistakes] = DETALHES[motion] ?? [[], []];
  return {
    muscles: muscles.map(([part, share]) => ({ name: PARTES[part]!, share })),
    mistakes: mistakes.map((index) => {
      const [id, region, label] = ERROS[index]!.split('|');
      return { id: id!, region: region!, label: label! };
    }),
  };
}
