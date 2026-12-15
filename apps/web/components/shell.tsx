'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronLeft,
  Command,
  LogOut,
  Menu,
  Search,
  Server as ServerIcon,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  MODULE_BY_KEY,
  MODULE_GROUPS,
  type RedcoreModule,
  SOCKET_EVENTS,
  visibleModules,
} from '@redcore/shared';
import { api } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { RequireAuth, useSession } from '@/lib/session';
import { BrandLogo } from './brand-mark';
import { useRealtime } from '@/lib/use-realtime';
import { cn } from './ui';
import { Badge, Modal } from './overlay';
import { MODULE_ICONS } from '@/lib/module-icons';
import { useToast } from './toast';

const SIDEBAR_KEY = 'redcore.sidebar.collapsed';

export function AppShell({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <RequireAuth>
      <Shell>{children}</Shell>
    </RequireAuth>
  );
}

function Shell({ children }: { children: React.ReactNode }): React.ReactElement {
  const { user, permissions, logout, moduleEnabled } = useSession();
  const { branding } = useBranding();
  const pathname = usePathname();
  const toast = useToast();

  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [unread, setUnread] = React.useState(0);
  const [userMenu, setUserMenu] = React.useState(false);

  React.useEffect(() => {
    setCollapsed(window.localStorage.getItem(SIDEBAR_KEY) === '1');
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
  };

  const loadUnread = React.useCallback(async () => {
    try {
      const response = await api<{ unread: number }>('/notifications?unread=true');
      setUnread(response.unread);
    } catch {
      // Silencieux : le badge n'est pas critique.
    }
  }, []);

  React.useEffect(() => {
    void loadUnread();
  }, [loadUnread]);

  const { connected } = useRealtime({
    onNotification: (notification) => {
      setUnread((current) => current + 1);
      toast.push({
        title: notification.title,
        description: notification.body,
        tone:
          notification.level === 'critical'
            ? 'error'
            : notification.level === 'warning'
              ? 'warning'
              : notification.level === 'success'
                ? 'success'
                : 'info',
      });
    },
  });

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const catalogModules = React.useMemo(() => visibleModules(permissions), [permissions]);
  const modules = React.useMemo(
    () => catalogModules.filter((module) => moduleEnabled(module.key)),
    [catalogModules, moduleEnabled],
  );
  const activeKey = React.useMemo(() => {
    if (pathname === '/') return 'dashboard';
    const match = modules
      .filter((module) => module.href !== '/' && pathname.startsWith(module.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    return match?.key ?? null;
  }, [modules, pathname]);

  const pageTitle = MODULE_BY_KEY[activeKey ?? 'dashboard']?.label ?? branding.name;

  React.useEffect(() => {
    document.title = `${pageTitle} · ${branding.name}`;
  }, [pageTitle, branding.name]);

  const nav = (
    <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-2 pb-4 rc-scroll-thin">
      {MODULE_GROUPS.map((group) => {
        const items = modules.filter((module) => module.group === group.key);
        if (items.length === 0) return null;
        return (
          <div key={group.key} className="mb-3">
            {!collapsed ? (
              <p className="px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint/80">
                {group.label}
              </p>
            ) : (
              <div className="mx-2 my-2 h-px bg-line/70" />
            )}
            <ul className="space-y-0.5">
              {items.map((module) => (
                <SidebarItem
                  key={module.key}
                  module={module}
                  active={activeKey === module.key}
                  collapsed={collapsed}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-void">
      <a href="#main-content" className="rc-skip-link">
        Aller au contenu principal
      </a>

      {/* Sidebar desktop */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-base/95 transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[68px]' : 'w-[258px]',
        )}
      >
        <Brand collapsed={collapsed} />
        {nav}
        <div className="border-t border-line p-2.5">
          <div className={cn('flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-2', collapsed && 'justify-center px-0')}>
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                connected ? 'bg-success rc-live-dot' : 'bg-warning',
              )}
            />
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-muted">
                  {connected ? 'Temps reel actif' : 'Temps reel inactif'}
                </p>
                <p className="truncate text-[10px] text-faint">v0.1.0 · Phase 1-2</p>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            className={cn(
              'mt-2 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[11.5px] text-faint transition-colors hover:bg-raised hover:text-ink',
              collapsed && 'justify-center px-0',
            )}
            aria-label={collapsed ? 'Deployer le menu' : 'Reduire le menu'}
          >
            <ChevronLeft className={cn('h-4 w-4 transition-transform', collapsed && 'rotate-180')} />
            {!collapsed ? 'Reduire le menu' : null}
          </button>
        </div>
      </aside>

      {/* Sidebar mobile */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <aside
            id="mobile-sidebar"
            aria-label="Navigation mobile"
            className="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-line bg-base rc-animate-fade"
          >
            <div className="flex items-center justify-between px-3">
              <Brand collapsed={false} />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-faint hover:text-ink"
                aria-label="Fermer le menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-base/85 px-3 backdrop-blur-md sm:px-5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-muted hover:bg-raised hover:text-ink lg:hidden"
            aria-label="Ouvrir le menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <span className="text-[12.5px] font-medium text-muted">{pageTitle}</span>
            {user ? (
              <Badge tone="muted" className="hidden md:inline-flex">
                {user.role.name}
              </Badge>
            ) : null}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8.5 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[12px] text-faint transition-colors hover:border-line-strong hover:text-muted sm:w-56"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden flex-1 text-left sm:inline">Rechercher…</span>
              <span className="hidden items-center gap-0.5 rounded border border-line px-1 py-0.5 text-[10px] text-faint sm:flex">
                <Command className="h-2.5 w-2.5" />K
              </span>
            </button>

            <Link
              href="/notifications"
              className="relative flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-ink"
              aria-label={
                unread > 0
                  ? `Centre de notifications, ${unread} non lue${unread > 1 ? 's' : ''}`
                  : 'Centre de notifications'
              }
            >
              <Bell className="h-4 w-4" />
              {unread > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9.5px] font-semibold text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
            </Link>

            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenu((open) => !open)}
                aria-expanded={userMenu}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1.5 transition-colors hover:border-line-strong"
              >
                <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-accent-soft text-[10px] font-semibold text-accent-bright">
                  {user?.displayName
                    .split(' ')
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </span>
                <span className="hidden max-w-28 truncate text-[12px] text-muted md:inline">
                  {user?.displayName}
                </span>
              </button>
              {userMenu ? (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setUserMenu(false)} />
                  <div className="absolute right-0 top-11 z-40 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-2xl rc-animate-rise">
                    <div className="border-b border-line px-2.5 py-2">
                      <p className="truncate text-[12.5px] font-medium text-ink">{user?.displayName}</p>
                      <p className="truncate text-[11px] text-faint">{user?.email}</p>
                      <p className="mt-1 flex items-center gap-1 text-[10.5px] text-faint">
                        <ShieldCheck className="h-3 w-3" /> {user?.role.name}
                        {user?.totpEnabled ? ' · 2FA active' : ' · 2FA inactive'}
                      </p>
                    </div>
                    <Link
                      href="/settings/security"
                      onClick={() => setUserMenu(false)}
                      className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] text-muted hover:bg-raised hover:text-ink"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Securite du compte
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenu(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-danger hover:bg-danger/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Se deconnecter
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-3 py-5 sm:px-5 lg:px-7">
          {children}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        modules={modules}
      />
    </div>
  );
}

function Brand({ collapsed }: { collapsed: boolean }): React.ReactElement {
  const { branding } = useBranding();
  return (
    <Link
      href="/"
      className={cn('flex h-14 items-center gap-2.5 border-b border-line px-3.5', collapsed && 'justify-center px-0')}
    >
      <BrandLogo className="h-8 w-8 text-[11.5px] font-bold tracking-tight" />
      {!collapsed ? (
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold tracking-[0.14em] text-ink">
            {branding.name}
          </span>
          <span className="block truncate text-[9.5px] uppercase tracking-[0.18em] text-faint">
            {branding.tagline}
          </span>
        </span>
      ) : null}
    </Link>
  );
}

function SidebarItem({
  module,
  active,
  collapsed,
}: {
  module: RedcoreModule;
  active: boolean;
  collapsed: boolean;
}): React.ReactElement {
  const Icon = MODULE_ICONS[module.icon] ?? ServerIcon;
  return (
    <li>
      <Link
        href={module.href}
        title={collapsed ? module.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition-colors',
          active
            ? 'bg-accent-soft/70 text-ink'
            : 'text-muted hover:bg-raised/70 hover:text-ink',
          collapsed && 'justify-center px-0 py-2.5',
        )}
      >
        {active ? (
          <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-accent" />
        ) : null}
        <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-accent-bright' : 'text-faint group-hover:text-muted')} />
        {!collapsed ? (
          <>
            <span className="truncate">{module.label}</span>
            {module.status !== 'live' ? (
              <span
                className={cn(
                  'ml-auto rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
                  module.status === 'partial'
                    ? 'bg-warning/10 text-warning/80'
                    : 'bg-line/70 text-faint',
                )}
              >
                {module.status === 'partial' ? 'partiel' : 'a venir'}
              </span>
            ) : null}
          </>
        ) : null}
      </Link>
    </li>
  );
}

/* ---------------------------------------------------------- Command palette */

interface PaletteServer {
  id: string;
  name: string;
  slug: string;
  status: string;
}

function CommandPalette({
  open,
  onClose,
  modules,
}: {
  open: boolean;
  onClose: () => void;
  modules: RedcoreModule[];
}): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const [servers, setServers] = React.useState<PaletteServer[]>([]);
  const router = useRouter();

  React.useEffect(() => {
    if (!open) return;
    setQuery('');
    api<{ servers: PaletteServer[] }>('/servers')
      .then((response) => setServers(response.servers))
      .catch(() => setServers([]));
  }, [open]);

  const normalized = query.trim().toLowerCase();
  const moduleResults = modules.filter(
    (module) =>
      !normalized ||
      module.label.toLowerCase().includes(normalized) ||
      module.key.includes(normalized) ||
      module.summary.toLowerCase().includes(normalized),
  );
  const serverResults = servers.filter(
    (server) =>
      !normalized ||
      server.name.toLowerCase().includes(normalized) ||
      server.slug.includes(normalized),
  );

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <Modal open={open} onClose={onClose} title="Recherche globale" wide>
      <input
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            const firstModule = moduleResults[0];
            const firstServer = serverResults[0];
            if (firstModule) go(firstModule.href);
            else if (firstServer) go(`/servers/${firstServer.id}`);
          }
        }}
        placeholder="Module, serveur, action…"
        aria-label="Recherche globale"
        className="mb-3 w-full rounded-lg border border-line bg-base px-3 py-2.5 text-[13px] text-ink placeholder:text-faint focus:border-accent/70 focus:outline-none"
      />

      <div className="max-h-80 overflow-y-auto rc-scroll-thin">
        {moduleResults.length > 0 ? (
          <>
            <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              Modules
            </p>
            {moduleResults.slice(0, 8).map((module) => {
              const Icon = MODULE_ICONS[module.icon] ?? ServerIcon;
              return (
                <button
                  key={module.key}
                  type="button"
                  onClick={() => go(module.href)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-raised"
                >
                  <Icon className="h-4 w-4 text-faint" />
                  <span className="flex-1">
                    <span className="block text-[12.5px] text-ink">{module.label}</span>
                    <span className="block truncate text-[11px] text-faint">{module.summary}</span>
                  </span>
                  {module.status !== 'live' ? (
                    <Badge tone={module.status === 'partial' ? 'warning' : 'muted'}>
                      {module.status === 'partial' ? 'Partiel' : 'A venir'}
                    </Badge>
                  ) : null}
                </button>
              );
            })}
          </>
        ) : null}

        {serverResults.length > 0 ? (
          <>
            <p className="mt-3 px-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              Serveurs
            </p>
            {serverResults.slice(0, 6).map((server) => (
              <button
                key={server.id}
                type="button"
                onClick={() => go(`/servers/${server.id}`)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-raised"
              >
                <ServerIcon className="h-4 w-4 text-faint" />
                <span className="flex-1 text-[12.5px] text-ink">{server.name}</span>
                <span className="text-[10.5px] text-faint">{server.slug}</span>
              </button>
            ))}
          </>
        ) : null}

        {moduleResults.length === 0 && serverResults.length === 0 ? (
          <p className="px-2 py-6 text-center text-[12px] text-faint">
            Aucun resultat pour « {query} ».
          </p>
        ) : null}
      </div>

      <p className="mt-3 border-t border-line pt-2 text-[10.5px] text-faint">
        Entree pour ouvrir le premier resultat · Echap pour fermer
      </p>
    </Modal>
  );
}

export { SOCKET_EVENTS };
