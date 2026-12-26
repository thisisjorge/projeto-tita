import { useCallback, useEffect, useState } from 'react';
import { isProgramLink } from '../../backup/program-link.js';
import { isNativePlatform } from '../../platform/platform-detector.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { hasLegacyData } from '../../services/legacy-migration-service.js';
import { codigoDoConvite, estadoDaConta } from '../../sync/index.js';

const KEY = 'tita-entrou';

const entered = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
};

/** Só a raiz do site mostra a entrada. Convite, treino por link, conta e dados antigos passam reto. */
const mayShowLanding = (): boolean =>
  window.location.pathname === '/' &&
  !isNativePlatform() &&
  !entered() &&
  !isProgramLink(window.location.hash) &&
  !codigoDoConvite() &&
  estadoDaConta().situacao === 'sem-conta' &&
  !hasLegacyData();

async function isEmpty(): Promise<boolean> {
  const db = getAppDatabase();
  if (!db.isOpen()) await db.open();
  const stores = ['workoutSnapshots', 'routines', 'activeWorkouts'] as const;
  return db.transaction(stores, 'readonly', async (tx) => {
    for (const store of stores) if ((await tx.getStore(store).getAll()).length) return false;
    return true;
  });
}

/** `null` enquanto confere se já existe treino neste aparelho. */
export function useFirstVisit(): [firstVisit: boolean | null, enter: () => void] {
  const [first, setFirst] = useState<boolean | null>(() => (mayShowLanding() ? null : false));
  useEffect(() => {
    if (first !== null) return;
    isEmpty().then(setFirst, () => setFirst(false));
  }, [first]);
  const enter = useCallback(() => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      // Sem armazenamento a entrada volta na próxima visita, e o app abre do mesmo jeito.
    }
    setFirst(false);
    window.scrollTo(0, 0);
  }, []);
  return [first, enter];
}
