import type { Exercise } from '../domain/entities/exercise.js';
import type { ExerciseRole } from '../domain/enums/exercise-role.js';
import { LINHAS, TABELAS } from './catalogo.js';

const CREATED_AT = '2026-01-01T00:00:00.000Z';

/** Os exercícios do catálogo compacto, no formato que o app usa. */
export const EXPANDED_EXERCISES: readonly Exercise[] = LINHAS.map(
  ([id, name, aliases, muscle, secondary, equipment, category, role, rest, steps]) => ({
    id,
    schemaVersion: 1,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    name,
    aliases,
    primaryMuscle: TABELAS.muscles[muscle]!,
    secondaryMuscles: secondary.map((index) => TABELAS.muscles[index]!),
    equipment: TABELAS.equipment[equipment]!,
    category: TABELAS.categories[category]!,
    instructions: steps,
    source: 'system',
    roles: role < 0 ? [] : [TABELAS.roles[role] as ExerciseRole],
    defaultRestSeconds: rest,
  }),
);
