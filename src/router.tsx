import React, { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { HomeGate } from './features/landing/HomeGate.js';
import { LoadingFallback } from './ui/components/LoadingFallback.js';
import { PageError } from './ui/components/PageError.js';

// Route-level code splitting via dynamic imports (Task 15.2)
const WorkoutView = lazy(() =>
  import('./features/workout/WorkoutView.js').then((m) => ({ default: m.WorkoutView })),
);
const RoutinesView = lazy(() =>
  import('./features/routines/RoutinesView.js').then((m) => ({ default: m.RoutinesView })),
);
const LibraryView = lazy(() =>
  import('./features/library/LibraryView.js').then((m) => ({ default: m.LibraryView })),
);
const HistoryView = lazy(() =>
  import('./features/history/HistoryView.js').then((m) => ({ default: m.HistoryView })),
);
const ProgressView = lazy(() =>
  import('./features/progress/ProgressView.js').then((m) => ({ default: m.ProgressView })),
);
const SettingsView = lazy(() =>
  import('./features/settings/SettingsView.js').then((m) => ({ default: m.SettingsView })),
);
const ConsistencyView = lazy(() =>
  import('./features/consistency/ConsistencyView.js').then((m) => ({
    default: m.ConsistencyView,
  })),
);
const YearView = lazy(() =>
  import('./features/year/YearView.js').then((m) => ({ default: m.YearView })),
);
const PlanView = lazy(() =>
  import('./features/year/PlanView.js').then((m) => ({ default: m.PlanView })),
);

const withSuspense = (Component: React.ComponentType, message?: string): React.ReactElement => (
  <Suspense fallback={<LoadingFallback message={message} />}>
    <Component />
  </Suspense>
);

export const routeConfig: RouteObject[] = [
  {
    path: '/',
    element: <HomeGate />,
    errorElement: <PageError />,
    children: [
      { index: true, element: withSuspense(WorkoutView, 'Carregando treino...') },
      { path: 'routines', element: withSuspense(RoutinesView, 'Carregando rotinas...') },
      { path: 'library', element: withSuspense(LibraryView, 'Carregando exercícios...') },
      { path: 'consistency', element: withSuspense(ConsistencyView, 'Carregando seus dias...') },
      { path: 'history', element: withSuspense(HistoryView, 'Carregando histórico...') },
      { path: 'progress', element: withSuspense(ProgressView, 'Carregando cargas...') },
      { path: 'plan', element: withSuspense(PlanView, 'Carregando plano...') },
      { path: 'settings', element: withSuspense(SettingsView, 'Carregando ajustes...') },
      // A página da versão antiga só apontava para cá, onde está a migração.
      { path: 'legacy', element: <Navigate to="/settings" replace /> },
    ],
  },
  {
    path: '/year',
    element: withSuspense(YearView, 'Somando seus treinos...'),
    errorElement: <PageError />,
  },
  // Endereços antigos que ainda podem estar salvos em algum lugar.
  { path: '/onboarding', element: <Navigate to="/" replace /> },
  { path: '/home', element: <Navigate to="/" replace /> },
];

const getBasename = (): string => {
  if (typeof window === 'undefined') return '/';
  if (window.location.pathname.startsWith('/v2')) return '/v2';
  if (window.location.pathname.startsWith('/app')) return '/app';
  return '/';
};

export const router =
  typeof window !== 'undefined'
    ? createBrowserRouter(routeConfig, { basename: getBasename() })
    : (null as unknown as ReturnType<typeof createBrowserRouter>);
