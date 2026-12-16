import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App.tsx';
import './index.css';
import { installFirestoreApiBridge } from './utils/firestoreBridge';

installFirestoreApiBridge();

const triggerFreshHardReload = () => {
  if (typeof (window as any).__gmHardReload === 'function') {
    (window as any).__gmHardReload();
    return;
  }
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('_r', String(Date.now()));
    window.location.replace(u.toString());
  } catch {
    window.location.reload();
  }
};

// Clear any legacy CacheStorage entries left by older Service Workers and keep Push SW fresh
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded) return;
    try {
      const key = 'gm_sw_reload_ts';
      const last = Number(sessionStorage.getItem(key) || '0');
      if (Date.now() - last < 5000) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // ignore storage errors
    }
    swReloaded = true;
    triggerFreshHardReload();
  });

  const checkSwUpdates = () => {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((registration) => {
          registration.update().catch(() => {});
        });
      })
      .catch(() => {});
  };

  if (!import.meta.env.DEV) {
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key).catch(() => {}))))
        .catch(() => {});
    }
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  } else {
    checkSwUpdates();
  }

  // Live build-version check so published link never stays on an older cached HTML/bundle
  let lastVersionCheckAt = 0;
  let versionReloadStarted = false;
  const checkLiveAppVersion = (force = false) => {
    if (import.meta.env.DEV || versionReloadStarted) return;
    const now = Date.now();
    if (!force && now - lastVersionCheckAt < 15000) return;
    lastVersionCheckAt = now;

    const currentBuildId = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';
    if (!currentBuildId) return;

    fetch(`/api/app-version?_t=${now}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const serverBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';
        if (!serverBuildId || serverBuildId === 'dev' || serverBuildId === currentBuildId) {
          return;
        }
        try {
          const reloadKey = 'gm_version_reload_id';
          if (sessionStorage.getItem(reloadKey) === serverBuildId) {
            return;
          }
          sessionStorage.setItem(reloadKey, serverBuildId);
        } catch {
          // ignore storage errors
        }
        versionReloadStarted = true;
        triggerFreshHardReload();
      })
      .catch(() => {});
  };

  if (!import.meta.env.DEV) {
    checkLiveAppVersion(true);
    setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        checkLiveAppVersion(false);
      }
    }, 60000);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkSwUpdates();
        checkLiveAppVersion(false);
      }
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', () => {
      checkSwUpdates();
      checkLiveAppVersion(false);
    });
    window.addEventListener('pageshow', (event) => {
      if ((event as PageTransitionEvent).persisted) {
        checkSwUpdates();
        checkLiveAppVersion(true);
      }
    });
  }
}

// Handle Vite chunk preload errors (e.g. after app update with stale cached HTML on mobile)
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const key = 'gm_preload_reload_ts';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 10000) {
      sessionStorage.setItem(key, String(Date.now()));
      if (typeof (window as any).__gmHardReload === 'function') {
        (window as any).__gmHardReload();
        return;
      }
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };
  declare props: Readonly<{ children: React.ReactNode }>;

  constructor(props: { children: React.ReactNode }) {
    super(props);
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error || ''),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('Erro ao renderizar aplicação:', error, info);
  }

  handleReload = () => {
    if (typeof (window as any).__gmHardReload === 'function') {
      (window as any).__gmHardReload();
      return;
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-yellow-100 text-yellow-600 flex items-center justify-center font-black text-xl">
              GM
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              Não foi possível abrir a página
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ocorreu uma falha momentânea ao carregar os dados no seu navegador. Toque no botão abaixo para atualizar e tentar novamente.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-3 px-5 rounded-xl bg-yellow-500 hover:bg-yellow-600 text-slate-900 font-bold text-sm shadow-md transition-colors"
            >
              Recarregar Página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Toaster position="top-right" richColors />
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
