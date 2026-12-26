import type { Constancia, SemanaDeTreino } from '../../sync/index.js';
import { plural } from '../year/format.js';

export const weekSentence = ({ feitos, planejados }: SemanaDeTreino): string =>
  planejados > 0
    ? `${feitos} de ${planejados} ${planejados === 1 ? 'dia planejado' : 'dias planejados'}`
    : feitos === 0
      ? 'Sem treino nesta semana'
      : plural(feitos, 'dia de treino', 'dias de treino');

/** Vazio enquanto não há semana cumprida, em vez de um zero que não informa nada. */
export const streakSentence = ({ sequencia }: Constancia): string =>
  sequencia > 0 ? `${plural(sequencia, 'semana cumprida', 'semanas cumpridas')} em seguida` : '';
