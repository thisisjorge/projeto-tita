import React, { Suspense, lazy } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LoadingFallback } from '../../ui/components/LoadingFallback.js';
import { codigoDoConvite } from '../../sync/index.js';
import { accountsAvailable } from './use-account.js';

const AcceptInvite = lazy(() =>
  import('./AcceptInvite.js').then((module) => ({ default: module.AcceptInvite })),
);

/** Quem abre o app por um link de convite vê primeiro a tela de criar a conta. */
export function InviteGate({ children }: { children: React.ReactNode }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const codigo = accountsAvailable() ? codigoDoConvite(hash) : null;
  if (!codigo) return children;
  return (
    <Suspense fallback={<LoadingFallback message="Abrindo o convite..." />}>
      <AcceptInvite codigo={codigo} onClose={() => void navigate('/', { replace: true })} />
    </Suspense>
  );
}
