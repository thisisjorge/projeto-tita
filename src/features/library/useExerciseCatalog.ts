import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Exercise } from '../../domain/entities/exercise.js';
import { ExerciseLibraryService } from '../../services/exercise-library-service.js';

/** Catálogo, favoritos e exercícios já treinados, lidos uma vez e atualizados a pedido. */
export function useExerciseCatalog(enabled = true) {
  const service = useMemo(() => new ExerciseLibraryService(), []);
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<ReadonlySet<string>>(new Set());
  const [recentIds, setRecentIds] = useState<readonly string[]>([]);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      await service.initialize();
      const [all, favorites, recent] = await Promise.all([
        service.getExercises(),
        service.getFavoriteIds(),
        service.getRecentExerciseIds(),
      ]);
      setFavoriteIds(new Set(favorites));
      setRecentIds(recent);
      setExercises(all);
      setFailed(false);
    } catch (error) {
      console.error('Erro ao carregar exercícios:', error);
      setFailed(true);
    }
  }, [service]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { service, exercises, favoriteIds, recentIds, failed, reload };
}
