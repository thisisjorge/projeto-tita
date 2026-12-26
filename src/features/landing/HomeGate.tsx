import React, { Suspense, lazy } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from '../../ui/layout/AppShell.js';
import { useFirstVisit } from './use-first-visit.js';

const Landing = lazy(() => import('./Landing.js').then((m) => ({ default: m.Landing })));

/** Quem chega sem nada vê a entrada. Quem já treina cai direto no treino de hoje. */
export function HomeGate() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [firstVisit, enter] = useFirstVisit();
  if (pathname !== '/' || firstVisit === false) return <AppShell />;
  if (firstVisit === null) return null;
  return (
    <Suspense fallback={null}>
      <Landing
        onStart={enter}
        onSignIn={() => {
          enter();
          void navigate('/settings');
        }}
      />
    </Suspense>
  );
}
