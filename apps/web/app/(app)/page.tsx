'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Cpu,
  Gauge,
  Plus,
  RefreshCw,
  Server as ServerIcon,
  Users,
  Wifi,
} from 'lucide-react';
import type { ServerView } from '@redcore/shared';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { api } from '@/lib/api';
import { formatDateTime, formatNumber, formatPercent, formatRelative, STATUS_LABELS } from '@/lib/format';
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

export default function DashboardPage(): React.ReactElement {
  const { user, can } = useSession();
  const { data, loading, error, reload } = useAsync<DashboardData>(() => api<DashboardData>('/dashboard'));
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
      if (!silent) setRefreshing(false);
    },
    [reload],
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

  React.useEffect(() => () => {
    if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
  }, []);

  const { connected } = useRealtime({
    onServerUpdated: scheduleRefresh,
    onMetrics: scheduleRefresh,
  });

  const kpis = data?.kpis;
  const servers = data?.servers ?? [];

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
        <div className="flex items-center gap-2">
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

      {loading && !data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-[92px]" />
          ))}
        </div>
      ) : kpis ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <StatCard
            label="Serveurs en ligne"
            value={`${kpis.serversOnline}/${kpis.serversTotal}`}
            hint={
              kpis.serversTotal === 0
                ? 'Aucun serveur enregistre'
                : `${kpis.serversOffline} hors ligne · ${kpis.serversMaintenance} maintenance`
            }
            icon={<ServerIcon className="h-3.5 w-3.5" />}
            tone="success"
          />
          <StatCard
            label="Joueurs connectes"
            value={formatNumber(kpis.playersOnline)}
            hint={`${formatNumber(kpis.uniquePlayers)} joueurs connus`}
            icon={<Users className="h-3.5 w-3.5" />}
            tone="accent"
          />
          <StatCard
            label="Agents connectes"
            value={`${kpis.agentsOnline}/${kpis.serversTotal}`}
            hint="Addon REDCORE actif"
            icon={<Wifi className="h-3.5 w-3.5" />}
            tone={kpis.agentsOnline === kpis.serversTotal && kpis.serversTotal > 0 ? 'success' : 'warning'}
          />
          <StatCard
            label="CPU moyen"
            value={formatPercent(kpis.cpuAverage)}
            hint={`RAM cumulee ${formatNumber(kpis.ramTotalMb)} Mo`}
            icon={<Cpu className="h-3.5 w-3.5" />}
            tone="info"
          />
          <StatCard
            label="Alertes 24 h"
            value={formatNumber(kpis.alerts24h)}
            hint={`${kpis.sanctions24h} sanction(s) · ${kpis.openTickets} ticket(s)`}
            icon={<AlertTriangle className="h-3.5 w-3.5" />}
            tone={kpis.alerts24h > 0 ? 'warning' : 'neutral'}
          />
          <StatCard
            label="Disponibilite"
            value={kpis.availability === null ? '—' : formatPercent(kpis.availability, 1)}
            hint="Serveurs operationnels"
            icon={<Gauge className="h-3.5 w-3.5" />}
            tone="success"
          />
        </div>
      ) : null}

      {data && servers.length === 0 ? <Onboarding /> : null}

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Charge CPU du reseau"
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
              series={[{ key: 'cpu', label: 'CPU moyen (%)', color: '#e11d2e' }]}
              height={210}
              yMax={100}
              emptyLabel="Aucune metrique : connectez un agent REDCORE pour alimenter ce graphique."
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Alertes recentes" subtitle="Evenements serveurs et securite" />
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
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Flotte de serveurs"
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

        <div className="space-y-3">
          <Card>
            <CardHeader title="Activite staff" subtitle="Dernieres actions journalisees" />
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

          <Card>
            <CardHeader title="Deploiements recents" subtitle="Pipeline DEV → PRODUCTION" />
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
        </div>
      </div>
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
