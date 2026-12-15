'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Cpu,
  Gauge,
  LayoutGrid,
  Plus,
  RefreshCw,
  Server as ServerIcon,
  Users,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_DASHBOARD_WIDGETS,
  REDCORE_MODULES,
  dashboardWidget,
  dashboardWidgetLabel,
  type DashboardWidgetsView,
  type ServerView,
} from '@redcore/shared';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber, formatPercent, formatRelative } from '@/lib/format';
import { AreaChart } from '@/components/charts';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ProgressBar,
  Skeleton,
} from '@/components/ui';
import { StatCard } from '@/components/overlay';
import { StatusPill } from '@/components/status-pill';

interface DashboardData {
  kpis: {
    serversTotal: number;
    serversOnline: number;
    serversOffline: number;
    serversMaintenance: number;
    playersOnline: number;
    uniquePlayers: number;
    agentsOnline: number;
    openTickets: number;
    sanctions24h: number;
    alerts24h: number;
    availability: number | null;
    cpuAverage: number | null;
    ramTotalMb: number;
  };
  servers: ServerView[];
  series: {
    points: { at: string; cpu: number | null; ramMb: number | null; players: number; fps: number | null }[];
    hasData: boolean;
  };
  events: {
    id: string;
    serverId: string;
    serverName: string;
    type: string;
    severity: string;
    message: string;
    at: string;
  }[];
  audit: { id: string; actorLabel: string; action: string; at: string }[];
  deployments: { id: string; environment: string; version: string; status: string; createdAt: string }[];
}

function widgetSpanClass(key: string): string {
  const size = dashboardWidget(key)?.size ?? 'wide';
  if (size === 'kpi') return 'xl:col-span-2';
  if (size === 'narrow') return 'md:col-span-2 xl:col-span-4';
  return 'md:col-span-2 xl:col-span-8';
}

export default function DashboardPage(): React.ReactElement {
  const { user, can, moduleEnabled } = useSession();
  const canViewWidgets = can('widgets.view');
  const canManageWidgets = can('widgets.manage');
  const { data, loading, error, reload } = useAsync<DashboardData>(() => api<DashboardData>('/dashboard'));
  const widgetsQuery = useAsync<DashboardWidgetsView | null>(
    () => (canViewWidgets ? api<DashboardWidgetsView>('/widgets') : Promise.resolve(null)),
    [canViewWidgets],
  );
  const reloadWidgets = widgetsQuery.reload;
  const [refreshing, setRefreshing] = React.useState(false);
  const refreshTimer = React.useRef<number | null>(null);

  const refresh = React.useCallback(
    async (silent = true) => {
      if (refreshTimer.current !== null) {
        window.clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
      if (!silent) setRefreshing(true);
      await reload(silent);
      if (canViewWidgets) await reloadWidgets(true);
      if (!silent) setRefreshing(false);
    },
    [reload, reloadWidgets, canViewWidgets],
  );

  // Plusieurs serveurs peuvent emettre des metriques dans la meme seconde :
  // un seul rechargement du dashboard est declenche par fenetre de 2 s.
  const scheduleRefresh = React.useCallback(() => {
    if (refreshTimer.current !== null) return;
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      void reload(true);
    }, 2000);
  }, [reload]);

  React.useEffect(
    () => () => {
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
    },
    [],
  );

  const { connected } = useRealtime({
    onServerUpdated: scheduleRefresh,
    onMetrics: scheduleRefresh,
  });

  const kpis = data?.kpis;
  const servers = data?.servers ?? [];
  const widgetsPending = canViewWidgets && widgetsQuery.loading && !widgetsQuery.data;
  const layout = Array.isArray(widgetsQuery.data?.widgets)
    ? widgetsQuery.data.widgets
    : DEFAULT_DASHBOARD_WIDGETS;
  const quickLinks = REDCORE_MODULES.filter(
    (module) =>
      module.quickAction && moduleEnabled(module.key) && (!module.permission || can(module.permission)),
  ).map((module) => ({ href: module.href, label: module.label, description: module.summary }));

  const renderWidget = (key: string): React.ReactNode => {
    switch (key) {
      case 'kpi_servers':
      case 'kpi_players':
      case 'kpi_agents':
      case 'kpi_cpu':
      case 'kpi_alerts':
      case 'kpi_availability': {
        if (loading && !data) return <Skeleton className="h-[92px]" />;
        if (!kpis) return null;
        switch (key) {
          case 'kpi_servers':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={`${kpis.serversOnline}/${kpis.serversTotal}`}
                hint={
                  kpis.serversTotal === 0
                    ? 'Aucun serveur enregistre'
                    : `${kpis.serversOffline} hors ligne · ${kpis.serversMaintenance} maintenance`
                }
                icon={<ServerIcon className="h-3.5 w-3.5" />}
                tone="success"
              />
            );
          case 'kpi_players':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={formatNumber(kpis.playersOnline)}
                hint={`${formatNumber(kpis.uniquePlayers)} joueurs connus`}
                icon={<Users className="h-3.5 w-3.5" />}
                tone="accent"
              />
            );
          case 'kpi_agents':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={`${kpis.agentsOnline}/${kpis.serversTotal}`}
                hint="Addon REDCORE actif"
                icon={<Wifi className="h-3.5 w-3.5" />}
                tone={kpis.agentsOnline === kpis.serversTotal && kpis.serversTotal > 0 ? 'success' : 'warning'}
              />
            );
          case 'kpi_cpu':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={formatPercent(kpis.cpuAverage)}
                hint={`RAM cumulee ${formatNumber(kpis.ramTotalMb)} Mo`}
                icon={<Cpu className="h-3.5 w-3.5" />}
                tone="info"
              />
            );
          case 'kpi_alerts':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={formatNumber(kpis.alerts24h)}
                hint={`${kpis.sanctions24h} sanction(s) · ${kpis.openTickets} ticket(s)`}
                icon={<AlertTriangle className="h-3.5 w-3.5" />}
                tone={kpis.alerts24h > 0 ? 'warning' : 'neutral'}
              />
            );
          case 'kpi_availability':
            return (
              <StatCard
                label={dashboardWidgetLabel(key)}
                value={kpis.availability === null ? '—' : formatPercent(kpis.availability, 1)}
                hint="Serveurs operationnels"
                icon={<Gauge className="h-3.5 w-3.5" />}
                tone="success"
              />
            );
          default:
            return null;
        }
      }
      case 'traffic':
        return (
          <Card>
            <CardHeader
              title={dashboardWidgetLabel('traffic')}
              subtitle={
                data?.series.hasData
                  ? `Metriques agents · tranches de 30 min`
                  : 'En attente de metriques agents'
              }
              action={<Badge tone="muted">{formatNumber(kpis?.serversTotal ?? 0)} serveurs</Badge>}
            />
            <CardBody>
              <AreaChart
                points={data?.series.points ?? []}
                series={[{ key: 'cpu', label: 'CPU moyen (%)', color: 'var(--color-accent)' }]}
                height={210}
                yMax={100}
                emptyLabel="Aucune metrique : connectez un agent REDCORE pour alimenter ce graphique."
              />
            </CardBody>
          </Card>
        );
      case 'alerts':
        return (
          <Card>
            <CardHeader title={dashboardWidgetLabel('alerts')} subtitle="Evenements serveurs et securite" />
            <CardBody className="space-y-2.5">
              {loading && !data ? (
                <Skeleton className="h-24" />
              ) : data && data.events.length > 0 ? (
                data.events.slice(0, 6).map((event) => (
                  <Link
                    key={event.id}
                    href={`/servers/${event.serverId}`}
                    className="block rounded-lg border border-line/70 bg-base/40 px-2.5 py-2 transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          event.severity === 'CRITICAL'
                            ? 'h-1.5 w-1.5 rounded-full bg-danger'
                            : event.severity === 'WARNING'
                              ? 'h-1.5 w-1.5 rounded-full bg-warning'
                              : 'h-1.5 w-1.5 rounded-full bg-info'
                        }
                      />
                      <span className="truncate text-[11.5px] font-medium text-muted">{event.serverName}</span>
                      <span className="ml-auto shrink-0 text-[10px] text-faint">{formatRelative(event.at)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-faint">{event.message}</p>
                  </Link>
                ))
              ) : (
                <EmptyState
                  icon={<Activity className="h-5 w-5" />}
                  title="Aucune alerte"
                  description="Les erreurs Lua, crashs et pertes d'agent apparaitront ici."
                  className="py-6"
                />
              )}
            </CardBody>
          </Card>
        );
      case 'servers':
        return (
          <Card>
            <CardHeader
              title={dashboardWidgetLabel('servers')}
              subtitle="Etat agent, joueurs et charge"
              action={
                <Link href="/servers" className="flex items-center gap-1 text-[11.5px] text-muted hover:text-ink">
                  Tout voir <ArrowUpRight className="h-3 w-3" />
                </Link>
              }
            />
            {servers.length === 0 ? (
              <EmptyState
                icon={<ServerIcon className="h-5 w-5" />}
                title="Aucun serveur"
                description="Ajoutez votre premier serveur, puis installez l'addon REDCORE pour remonter l'etat reel."
              />
            ) : (
              <div className="grid gap-2.5 p-3 sm:grid-cols-2">
                {servers.map((server) => (
                  <Link
                    key={server.id}
                    href={`/servers/${server.id}`}
                    className="rounded-xl border border-line bg-base/40 p-3 transition-colors hover:border-line-strong"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[13px] font-medium text-ink">{server.name}</p>
                      <StatusPill status={server.maintenance ? 'MAINTENANCE' : server.status} />
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-faint">
                      {server.environment} · {server.region ?? 'region non definie'} · {server.slug}
                    </p>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <p className="text-faint">Joueurs</p>
                        <p className="text-ink">
                          {server.live.players}/{server.live.maxPlayers}
                        </p>
                      </div>
                      <div>
                        <p className="text-faint">CPU</p>
                        <p className="text-ink">{formatPercent(server.live.cpuPercent)}</p>
                      </div>
                      <div>
                        <p className="text-faint">RAM</p>
                        <p className="text-ink">
                          {server.live.ramMb ? `${formatNumber(server.live.ramMb)} Mo` : '—'}
                        </p>
                      </div>
                    </div>

                    <ProgressBar
                      value={
                        server.live.cpuPercent ??
                        (server.live.maxPlayers > 0
                          ? (server.live.players / server.live.maxPlayers) * 100
                          : null)
                      }
                      tone={
                        (server.live.cpuPercent ?? 0) > 85
                          ? 'danger'
                          : (server.live.cpuPercent ?? 0) > 65
                            ? 'warning'
                            : 'accent'
                      }
                      className="mt-2.5"
                    />

                    <div className="mt-2 flex items-center justify-between text-[10.5px]">
                      <span className={server.agent.online ? 'text-success' : 'text-faint'}>
                        {server.agent.online ? 'Agent connecte' : 'Agent hors ligne'}
                      </span>
                      <span className="text-faint">
                        {server.agent.lastSeenAt ? formatRelative(server.agent.lastSeenAt) : 'jamais vu'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        );
      case 'staff_activity':
        return (
          <Card>
            <CardHeader title={dashboardWidgetLabel('staff_activity')} subtitle="Dernieres actions journalisees" />
            <CardBody className="space-y-2.5">
              {data && data.audit.length > 0 ? (
                data.audit.slice(0, 6).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] text-muted">{entry.actorLabel}</p>
                      <p className="truncate font-mono text-[10.5px] text-faint">{entry.action}</p>
                    </div>
                    <span className="ml-auto shrink-0 text-[10px] text-faint">{formatRelative(entry.at)}</span>
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-[11.5px] text-faint">Aucune action enregistree.</p>
              )}
            </CardBody>
          </Card>
        );
      case 'deployments':
        return (
          <Card>
            <CardHeader title={dashboardWidgetLabel('deployments')} subtitle="Pipeline DEV → PRODUCTION" />
            <CardBody>
              {data && data.deployments.length > 0 ? (
                <ul className="space-y-2 text-[11.5px]">
                  {data.deployments.map((deployment) => (
                    <li key={deployment.id} className="flex items-center justify-between gap-2">
                      <span className="text-muted">
                        {deployment.version} · {deployment.environment}
                      </span>
                      <Badge tone="muted">{deployment.status}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={<Activity className="h-5 w-5" />}
                  title="Aucun deploiement"
                  description="Le pipeline sera disponible en Phase 5 (studio Lua et preproduction)."
                  className="py-5"
                />
              )}
            </CardBody>
          </Card>
        );
      case 'quick_actions':
        return (
          <Card>
            <CardHeader title={dashboardWidgetLabel('quick_actions')} subtitle="Raccourcis adaptes a vos permissions" />
            <CardBody>
              {quickLinks.length === 0 ? (
                <p className="py-4 text-center text-[11.5px] text-faint">
                  Aucun raccourci disponible avec vos permissions actuelles.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {quickLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="flex items-center justify-between gap-3 rounded-lg border border-line/70 bg-base/40 px-3 py-2.5 transition-colors hover:border-line-strong"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-medium text-ink">{link.label}</span>
                        <span className="block truncate text-[10.5px] text-faint">{link.description}</span>
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-faint" />
                    </Link>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        );
      default:
        return null;
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">
            Centre de commandement
          </p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">
            Bonjour {user?.displayName.split(' ')[0] ?? '—'}
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            {formatDateTime(new Date())} · {connected ? 'flotte en temps reel' : 'temps reel inactif'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canViewWidgets ? (
            <Link href="/modules/widgets">
              <Button size="sm" variant="ghost">
                <LayoutGrid className="h-3.5 w-3.5" /> {canManageWidgets ? 'Personnaliser' : 'Consulter'}
              </Button>
            </Link>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => void refresh(false)} loading={refreshing}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {can('servers.manage') ? (
            <Link href="/servers?new=1">
              <Button size="sm" variant="primary">
                <Plus className="h-3.5 w-3.5" /> Nouveau serveur
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      {error ? (
        <Card className="border-danger/30">
          <CardBody className="text-[12.5px] text-danger">{error}</CardBody>
        </Card>
      ) : null}

      {widgetsQuery.error && canViewWidgets ? (
        <Card className="border-warning/30">
          <CardBody className="text-[12px] text-warning">
            Composition des widgets indisponible : affichage de tous les widgets par défaut.
          </CardBody>
        </Card>
      ) : null}

      {data && servers.length === 0 ? <Onboarding /> : null}

      {widgetsPending ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={`widget-skeleton-${index}`} className="xl:col-span-2">
              <Skeleton className="h-[92px]" />
            </div>
          ))}
          <div className="md:col-span-2 xl:col-span-8">
            <Skeleton className="h-[280px]" />
          </div>
          <div className="md:col-span-2 xl:col-span-4">
            <Skeleton className="h-[280px]" />
          </div>
        </div>
      ) : layout.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LayoutGrid className="h-5 w-5" />}
            title="Tableau de bord vide"
            description={
              canManageWidgets
                ? 'Tous les widgets sont masqués. Réactivez-en depuis la page Widgets du tableau de bord.'
                : 'Aucun widget actif pour votre compte.'
            }
          />
          {canViewWidgets ? (
            <div className="flex justify-center pb-4">
              <Link href="/modules/widgets">
                <Button size="sm" variant={canManageWidgets ? 'primary' : 'secondary'}>
                  <LayoutGrid className="h-3.5 w-3.5" /> {canManageWidgets ? 'Configurer mes widgets' : 'Voir les widgets'}
                </Button>
              </Link>
            </div>
          ) : null}
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          {layout.map((key) => {
            const content = renderWidget(key);
            if (!content) return null;
            return (
              <div key={key} className={widgetSpanClass(key)}>
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Onboarding(): React.ReactElement {
  const steps = [
    {
      title: '1 · Creer le serveur',
      body: "Declarez votre serveur DarkRP, son environnement et ses slots. Un jeton d'agent est genere une seule fois.",
      href: '/servers?new=1',
      cta: 'Creer un serveur',
    },
    {
      title: '2 · Installer l’agent REDCORE',
      body: "Deposez l'addon Lua dans le serveur de jeu et renseignez l'URL, l'identifiant et le jeton dans les ConVars.",
      href: '/servers',
      cta: 'Voir les instructions agent',
    },
    {
      title: '3 · Associer Pterodactyl',
      body: 'Renseignez les cles API du panel pour piloter l’alimentation et lire les ressources reelles.',
      href: '/settings/integrations',
      cta: 'Configurer Pterodactyl',
    },
  ];

  return (
    <Card className="border-accent/25 bg-accent-soft/20">
      <CardHeader
        title="Demarrez votre reseau"
        subtitle="Trois etapes, aucune donnee simulee : chaque etat affiche correspond a une source reelle."
      />
      <div className="grid gap-3 p-4 md:grid-cols-3">
        {steps.map((step) => (
          <div key={step.title} className="rounded-lg border border-line bg-base/50 p-3.5">
            <p className="text-[12.5px] font-semibold text-ink">{step.title}</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-faint">{step.body}</p>
            <Link href={step.href} className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] text-accent-bright">
              {step.cta} <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        ))}
      </div>
    </Card>
  );
}
