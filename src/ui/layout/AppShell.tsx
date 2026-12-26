import React, { useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { applyTheme, readTheme } from '../theme.js';
import { serviceWorkerManager, type PwaState } from '../../services/service-worker-manager.js';
import { StatusBanner } from '../components/StatusBanner.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { IdbActiveWorkoutRepository } from '../../repositories/indexeddb/idb-workout-repository.js';
import { prefetchRouteChunks } from '../../services/route-prefetcher.js';
import { InviteGate } from '../../features/account/InviteGate.js';
import { InstallNotice } from '../../features/install/InstallNotice.js';
import { ImportProvider } from '../../features/import/ImportProvider.js';
import {
  DumbbellIcon,
  ClipboardIcon,
  BookIcon,
  CalendarIcon,
  SettingsIcon,
  SunIcon,
  MoonIcon,
  TitaBrandMonogram,
  type IconProps,
} from '../components/icons.js';

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: React.FC<IconProps>;
}

const MAIN: readonly NavItem[] = [
  { path: '/', label: 'Treino', icon: DumbbellIcon },
  { path: '/routines', label: 'Rotinas', icon: ClipboardIcon },
  { path: '/library', label: 'Exercícios', icon: BookIcon },
  { path: '/consistency', label: 'Constância', icon: CalendarIcon },
];
const SETTINGS: NavItem = { path: '/settings', label: 'Ajustes', icon: SettingsIcon };
/** Telas que ficam dentro de Constância. */
const WITHIN_CONSISTENCY = ['/consistency', '/progress', '/history', '/plan', '/year'];

export const AppShell: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(readTheme);
  const [pwaState, setPwaState] = useState<PwaState>(serviceWorkerManager.getState());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    // Non-blocking prefetch of secondary route chunks for offline PWA readiness
    void prefetchRouteChunks();

    // Configure active workout checker for update deferral
    serviceWorkerManager.setActiveWorkoutChecker(async () => {
      try {
        const db = getAppDatabase();
        const repo = new IdbActiveWorkoutRepository(db);
        const active = await repo.getActive();
        return active !== null && (active.status === 'IN_PROGRESS' || active.status === 'PAUSED');
      } catch {
        return false;
      }
    });

    return serviceWorkerManager.subscribe((state) => {
      setPwaState(state);
      setIsOnline(state.isOnline);
    });
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => applyTheme(theme), [theme]);

  const isActive = (path: string) =>
    path === '/consistency'
      ? WITHIN_CONSISTENCY.includes(location.pathname)
      : location.pathname === path;

  const at = MAIN.findIndex(({ path }) => isActive(path));
  const pill = (
    <i
      className="tita-nav-pill"
      aria-hidden="true"
      data-off={at < 0 || undefined}
      style={{ '--at': Math.max(0, at) } as React.CSSProperties}
    />
  );
  const item = ({ path, label, icon: Icon }: NavItem, className?: string) => (
    <button
      key={path}
      type="button"
      className={className}
      aria-label={label}
      title={className ? label : undefined}
      aria-current={isActive(path) ? 'page' : undefined}
      onClick={() => navigate(path)}
    >
      <Icon size={22} />
      <span className="nav-label">{label}</span>
    </button>
  );
  const themeButton = (className: string, withLabel = false) => (
    <button
      type="button"
      className={className}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      title="Alternar tema"
      aria-label="Alternar tema claro e escuro"
    >
      {theme === 'dark' ? <SunIcon size={20} /> : <MoonIcon size={20} />}
      {withLabel && (
        <span className="nav-label">{theme === 'dark' ? 'Tema claro' : 'Tema escuro'}</span>
      )}
    </button>
  );

  return (
    <div className="tita-shell">
      <a href="#main-content" className="tita-skip-link">
        Pular para o conteúdo principal
      </a>

      <InstallNotice />

      <aside className="tita-sidebar">
        <span className="tita-brand">
          <TitaBrandMonogram size={28} />
          <span className="nav-label">Titã</span>
        </span>
        <nav aria-label="Navegação principal">
          {pill}
          {MAIN.map((entry) => item(entry, 'tita-nav-item'))}
        </nav>
        <div className="tita-sidebar__foot">
          {item(SETTINGS, 'tita-nav-item')}
          {themeButton('tita-nav-item', true)}
        </div>
      </aside>

      <div className="tita-shell__column">
        <header className="tita-top-header">
          <span className="tita-brand">
            <TitaBrandMonogram size={26} />
            Titã
          </span>
          <span className="tita-top-header__tools">
            {themeButton('tita-icon-button')}
            <button
              type="button"
              className="tita-icon-button"
              aria-label="Ajustes"
              title="Ajustes"
              aria-current={isActive('/settings') ? 'page' : undefined}
              onClick={() => navigate('/settings')}
            >
              <SettingsIcon size={22} />
            </button>
          </span>
        </header>

        {!isOnline && (
          <p className="tita-offline" data-testid="connection-status" role="status">
            Sem internet. Seus treinos continuam sendo salvos neste aparelho.
          </p>
        )}

        <main id="main-content" tabIndex={-1}>
          {pwaState.isUpdateAvailable && (
            <div data-testid="pwa-update-banner" style={{ marginBottom: 'var(--tita-space-4)' }}>
              <StatusBanner
                variant="info"
                title="Tem versão nova do Titã"
                message={
                  pwaState.isUpdateDeferred
                    ? 'Termine o treino e atualize depois. Nada se perde.'
                    : 'Já foi baixada. Seus dados ficam como estão.'
                }
                action={{
                  label: 'Atualizar agora',
                  onClick: () => serviceWorkerManager.applyUpdate(),
                  testId: 'pwa-update-now-button',
                }}
                onDismiss={
                  pwaState.isUpdateDeferred ? () => serviceWorkerManager.deferUpdate() : undefined
                }
              />
            </div>
          )}
          <ImportProvider>
            <InviteGate>
              <div key={location.pathname} className="tita-page">
                <Outlet />
              </div>
            </InviteGate>
          </ImportProvider>
        </main>

        <nav aria-label="Navegação inferior" className="tita-bottom-nav">
          {pill}
          {MAIN.map((entry) => item(entry))}
        </nav>
      </div>
    </div>
  );
};
