import React, { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from './ui/layout/AppShell.js';
import { opensInApp } from './platform/app-entry.js';
import { LoadingFallback } from './ui/components/LoadingFallback.js';

// Route-level code splitting via dynamic imports (Task 15.2)
const WorkoutView = lazy(() =>
  import('./features/workout/WorkoutView.js').then((m) => ({ default: m.WorkoutView })),
);
const PublicHome = lazy(() =>
  import('./features/public-home/PublicHome.js').then((m) => ({ default: m.PublicHome })),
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
const OnboardingView = lazy(() =>
  import('./features/onboarding/OnboardingView.js').then((m) => ({ default: m.OnboardingView })),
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

const startsInApp = opensInApp();

export const routeConfig: RouteObject[] = [
  // O site de apresentação tem o próprio layout, sem a navegação do app.
  ...(startsInApp ? [] : [{ path: '/', element: withSuspense(PublicHome) }]),
  { path: '/home', element: withSuspense(PublicHome) },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: withSuspense(WorkoutView, 'Carregando treino...') },
      { path: 'routines', element: withSuspense(RoutinesView, 'Carregando rotinas...') },
      { path: 'library', element: withSuspense(LibraryView, 'Carregando exercícios...') },
      { path: 'history', element: withSuspense(HistoryView, 'Carregando histórico...') },
      { path: 'progress', element: withSuspense(ProgressView, 'Carregando progresso...') },
      { path: 'plan', element: withSuspense(PlanView, 'Carregando plano...') },
      { path: 'settings', element: withSuspense(SettingsView, 'Carregando ajustes...') },
      // A página da versão antiga só apontava para cá, onde está a migração.
      { path: 'legacy', element: <Navigate to="/settings" replace /> },
    ],
  },
  { path: '/year', element: withSuspense(YearView, 'Somando seus treinos...') },
  { path: '/onboarding', element: withSuspense(OnboardingView, 'Abrindo o Titã...') },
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
