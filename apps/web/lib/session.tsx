'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { hasPermission, type SessionUser } from '@redcore/shared';
import { BrandLogo } from '@/components/brand-mark';
import { useBranding } from './branding';
import { api, ApiError, errorMessage } from './api';

interface AuthResponse {
  user: SessionUser;
  permissions: string[];
  realtimeUrl: string | null;
}

interface SessionContextValue {
  loading: boolean;
  user: SessionUser | null;
  permissions: string[];
  realtimeUrl: string | null;
  enabledModules: Record<string, boolean>;
  error: string | null;
  can: (permission: string) => boolean;
  moduleEnabled: (key: string) => boolean;
  reload: () => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [state, setState] = React.useState<{
    loading: boolean;
    user: SessionUser | null;
    permissions: string[];
    realtimeUrl: string | null;
    enabledModules: Record<string, boolean>;
    error: string | null;
  }>({ loading: true, user: null, permissions: [], realtimeUrl: null, enabledModules: {}, error: null });

  const router = useRouter();

  const reload = React.useCallback(async () => {
    try {
      const response = await api<AuthResponse>('/auth/me');
      let enabledModules: Record<string, boolean> = {};
      try {
        const catalogue = await api<{ modules: { key: string; enabled: boolean }[] }>('/settings/modules');
        enabledModules = Object.fromEntries(catalogue.modules.map((module) => [module.key, module.enabled]));
      } catch {
        // Catalogue illisible (permission absente) : tous les modules restent visibles.
      }
      setState({
        loading: false,
        user: response.user,
        permissions: response.permissions,
        realtimeUrl: response.realtimeUrl,
        enabledModules,
        error: null,
      });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setState({
        loading: false,
        user: null,
        permissions: [],
        realtimeUrl: null,
        enabledModules: {},
        error: status === 401 ? null : errorMessage(error),
      });
    }
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const logout = React.useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // La deconnexion locale reste valable meme si l'appel echoue.
    }
    setState({ loading: false, user: null, permissions: [], realtimeUrl: null, enabledModules: {}, error: null });
    router.replace('/login');
    router.refresh();
  }, [router]);

  const can = React.useCallback(
    (permission: string) => hasPermission(state.permissions, permission),
    [state.permissions],
  );

  const moduleEnabled = React.useCallback(
    (key: string) => state.enabledModules[key] !== false,
    [state.enabledModules],
  );

  const value = React.useMemo<SessionContextValue>(
    () => ({ ...state, can, moduleEnabled, reload, logout }),
    [state, can, moduleEnabled, reload, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = React.useContext(SessionContext);
  if (!context) throw new Error('useSession doit etre utilise dans un SessionProvider.');
  return context;
}

export function RequireAuth({ children }: { children: React.ReactNode }): React.ReactElement {
  const { loading, user, error } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  React.useEffect(() => {
    if (!loading && !user) {
      const next = pathname && pathname !== '/' ? `?next=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${next}`);
    }
  }, [loading, user, pathname, router]);

  if (loading || !user) return <BootScreen error={error} />;
  return <>{children}</>;
}

function BootScreen({ error }: { error: string | null }): React.ReactElement {
  const { branding } = useBranding();
  return (
    <div className="rc-grid-bg flex min-h-screen items-center justify-center bg-void">
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-accent/40 bg-accent-soft">
          <BrandLogo className="h-full w-full rounded-xl border-0 bg-transparent text-[15px] font-bold tracking-tight" />
        </div>
        {error ? (
          <>
            <p className="text-[13px] text-danger">{error}</p>
            <p className="mt-1 text-xs text-faint">
              Verifiez que l’API REDCORE est demarree, puis rechargez la page.
            </p>
          </>
        ) : (
          <>
            <p className="text-[13px] text-muted">Connexion a {branding.name}…</p>
            <div className="mx-auto mt-4 h-1 w-40 overflow-hidden rounded-full bg-line">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-accent" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
