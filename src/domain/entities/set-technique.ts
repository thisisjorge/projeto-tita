/**
 * Técnicas que mudam o jeito de fazer a série. Todos os campos são opcionais e aditivos:
 * registros e backups anteriores não têm nenhum deles e continuam valendo.
 */

/** Uma queda de carga dentro da mesma série, sem descanso. */
export interface SetDrop {
  readonly weight?: number;
  readonly reps?: number;
  /** Queda sem número de repetições combinado: vai até a falha. */
  readonly toFailure?: boolean;
  /** Fração da carga da série, quando a ficha define (0,5 é metade). */
  readonly loadFactor?: number;
}

/** Série feita em blocos curtos com a mesma carga. */
export interface SetCluster {
  readonly blocks: number;
  readonly reps: number;
  readonly restSeconds: number;
  /** Blocos já feitos nesta série. */
  readonly done?: number;
}

export interface SetTechnique {
  /** Segundos parado na contração, em cada repetição. */
  readonly holdSeconds?: number;
  /** Lembrete curto que aparece junto da série. */
  readonly cue?: string;
  readonly drops?: readonly SetDrop[];
  readonly cluster?: SetCluster;
}

/** Copia só os campos de técnica que existem, sem criar chaves vazias. */
export function techniqueOf(source: SetTechnique): SetTechnique {
  return {
    ...(source.holdSeconds ? { holdSeconds: source.holdSeconds } : {}),
    ...(source.cue ? { cue: source.cue } : {}),
    ...(source.drops?.length ? { drops: source.drops.map((drop) => ({ ...drop })) } : {}),
    ...(source.cluster ? { cluster: { ...source.cluster } } : {}),
  };
}

/** A mesma técnica pronta para outra execução: sem blocos feitos e com as cargas da última vez. */
export function freshTechnique(source: SetTechnique, previous?: SetTechnique): SetTechnique {
  const { cluster, drops, ...rest } = techniqueOf(source);
  return {
    ...rest,
    ...(drops
      ? {
          drops: drops.map((drop, index) => ({
            ...drop,
            weight: previous?.drops?.[index]?.weight ?? drop.weight,
          })),
        }
      : {}),
    ...(cluster
      ? {
          cluster: { blocks: cluster.blocks, reps: cluster.reps, restSeconds: cluster.restSeconds },
        }
      : {}),
  };
}

/** Metade de 25 kg vira 12,5 kg: arredonda para o meio quilo que existe na academia. */
export const dropLoad = (weight: number, factor: number): number =>
  Math.round(weight * factor * 2) / 2;

/** Repetições feitas, somando as quedas. */
export function totalSetReps(set: { reps?: number; drops?: readonly SetDrop[] }): number {
  return (set.drops ?? []).reduce((sum, drop) => sum + (drop.reps ?? 0), set.reps ?? 0);
}
