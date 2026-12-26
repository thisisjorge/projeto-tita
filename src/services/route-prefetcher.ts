import { storedBytes } from '../exercise-3d/store.js';

/**
 * Route prefetcher: downloads secondary route chunks asynchronously during idle time
 * to populate the browser cache and Service Worker shell cache for offline readiness (REQ-8).
 */
export const prefetchRouteChunks = async (): Promise<void> => {
  if (typeof window === 'undefined') return;

  await Promise.allSettled([
    import('../features/routines/RoutinesView.js'),
    import('../features/library/LibraryView.js'),
    import('../features/consistency/ConsistencyView.js'),
    import('../features/history/HistoryView.js'),
    import('../features/progress/ProgressView.js'),
    import('../features/settings/SettingsView.js'),
    import('../features/year/YearView.js'),
    import('../features/year/PlanView.js'),
  ]);
  // Quem já viu exercícios em 3D continua vendo sem internet depois de atualizar o app.
  if (storedBytes() > 0) await import('../exercise-3d/player/index.js').catch(() => {});
};
