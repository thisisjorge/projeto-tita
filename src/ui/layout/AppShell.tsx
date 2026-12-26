import React, { useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { applyTheme, readTheme } from '../theme.js';
import { serviceWorkerManager, type PwaState } from '../../services/service-worker-manager.js';
import { StatusBanner } from '../components/StatusBanner.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { IdbActiveWorkoutRepository } from '../../repositories/indexeddb/idb-workout-repository.js';
import { prefetchRouteChunks } from '../../services/route-prefetcher.js';
import { opensInApp } from '../../platform/app-entry.js';
import {
  onNativeIncomingJson,
  hasNativeIncomingJson,
  isAndroidApk,
} from '../../platform/native-incoming-json.js';
import {
  DumbbellIcon,
  ClipboardIcon,
  BookIcon,
  CalendarIcon,
  ChartIcon,
  MoreIcon,
  SettingsIcon,
  TrophyIcon,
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
  { path: '/progress', label: 'Progresso', icon: ChartIcon },
];
const MORE: readonly NavItem[] = [
  { path: '/history', label: 'Histórico', icon: CalendarIcon },
  { path: '/plan', label: 'Plano do ano', icon: TrophyIcon },
  { path: '/settings', label: 'Ajustes', icon: SettingsIcon },
];

export const AppShell: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState(readTheme);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pwaState, setPwaState] = useState<PwaState>(serviceWorkerManager.getState());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    if (!isAndroidApk()) return;
    let live = true;
    const received = () => {
      if (!live) return;
      navigate('/routines');
      window.dispatchEvent(new Event('tita-native-json-received'));
    };
    let listener: { remove: () => Promise<void> } | null = null;
    void onNativeIncomingJson(received).then((handle) => {
      if (!live) void handle?.remove();
      else listener = handle;
    });
    // Cold starts can receive the intent before the WebView registers the listener.
    void hasNativeIncomingJson().then((present) => {
      if (present) received();
    });
    return () => {
      live = false;
      void listener?.remove();
    };
  }, [navigate]);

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
  useEffect(() => setMoreOpen(false), [location.pathname]);

  const goTo = (path: string) => {
    setMoreOpen(false);
    if (!opensInApp()) {
      window.location.assign(`/app${path === '/' ? '' : path}`);
      return;
    }
    navigate(path);
  };
  const isActive = (path: string) =>
    location.pathname === path || (path === '/plan' && location.pathname === '/year');

  const item = ({ path, label, icon: Icon }: NavItem, className?: string) => (
    <button
      key={path}
      type="button"
      className={className}
      aria-label={label}
      title={className ? label : undefined}
      aria-current={isActive(path) ? 'page' : undefined}
      onClick={() => goTo(path)}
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

      <aside className="tita-sidebar">
        <span className="tita-brand">
          <TitaBrandMonogram size={28} />
          <span className="nav-label">Titã</span>
        </span>
        <nav aria-label="Navegação principal">
          {[...MAIN, ...MORE].map((entry) => item(entry, 'tita-nav-item'))}
        </nav>
        <div className="tita-sidebar__foot">{themeButton('tita-nav-item', true)}</div>
      </aside>

      <div className="tita-shell__column">
        <header className="tita-top-header">
          <span className="tita-brand">
            <TitaBrandMonogram size={26} />
            Titã
          </span>
          {themeButton('tita-icon-button')}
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
          <Outlet />
        </main>

        <nav aria-label="Navegação inferior" className="tita-bottom-nav">
          {MAIN.map((entry) => item(entry))}
          <div className="tita-bottom-nav__more">
            {moreOpen && (
              <div id="tita-mobile-more-menu" className="tita-bottom-nav__menu">
                {MORE.map((entry) => item(entry, 'tita-nav-item'))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setMoreOpen(false);
              }}
              aria-label="Mais destinos"
              aria-expanded={moreOpen}
              aria-controls="tita-mobile-more-menu"
              aria-current={MORE.some((entry) => isActive(entry.path)) ? 'page' : undefined}
            >
              <MoreIcon size={22} />
              <span>Mais</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
};
