'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CircleStop,
  Cpu,
  HardDrive,
  KeyRound,
  Play,
  RefreshCw,
  RotateCw,
  Send,
  Terminal,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import type { LivePlayer, ServerView } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { useToast } from '@/components/toast';
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelative,
  ENVIRONMENT_LABELS,
  SEVERITY_LABELS,
} from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeBlock,
  CopyButton,
  EmptyState,
  InlineNotice,
  Input,
  Field,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Switch,
  Tabs,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { StatusPill } from '@/components/status-pill';

type TabKey = 'overview' | 'console' | 'players' | 'agent' | 'settings';

interface MetricPoint {
  at: string;
  cpu: number | null;
  ramMb: number | null;
  players: number;
  fps: number | null;
}

interface LogLine {
  id?: string;
  stream: string;
  line: string;
  at: string;
}

interface EventRow {
  id: string;
  type: string;
  severity: string;
  message: string;
  at: string;
}

interface CommandRow {
  id: string;
  type: string;
  status: string;
  payload: unknown;
  output: string | null;
  error: string | null;
  createdAt: string;
}

interface Resources {
  available: boolean;
  reason?: string;
  state?: string;
  cpuPercent?: number;
  memoryBytes?: number;
  diskBytes?: number;
  networkRxBytes?: number;
  networkTxBytes?: number;
  uptimeMs?: number;
}

interface ConfirmState {
  title: string;
  body: string;
  label: string;
  danger?: boolean;
  run: () => Promise<void>;
}

export default function ServerDetailPage(): React.ReactElement {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();

  const detail = useAsync<{ server: ServerView }>(() => api<{ server: ServerView }>(`/servers/${id}`), [id]);
  const [apiBaseUrl, setApiBaseUrl] = React.useState('');

  React.useEffect(() => {
    setApiBaseUrl(window.location.origin);
  }, []);
  const server = detail.data?.server ?? null;

  const [tab, setTab] = React.useState<TabKey>('overview');
  const [logs, setLogs] = React.useState<LogLine[]>([]);
  const [players, setPlayers] = React.useState<LivePlayer[]>([]);
  const [metrics, setMetrics] = React.useState<MetricPoint[]>([]);
  const [events, setEvents] = React.useState<EventRow[]>([]);
  const [commands, setCommands] = React.useState<CommandRow[]>([]);
  const [resources, setResources] = React.useState<Resources | null>(null);
  const [resourcesLoading, setResourcesLoading] = React.useState(false);

  const [command, setCommand] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [confirm, setConfirm] = React.useState<ConfirmState | null>(null);
  const [confirmLoading, setConfirmLoading] = React.useState(false);
  const [tokenModal, setTokenModal] = React.useState<string | null>(null);
  const [playerAction, setPlayerAction] = React.useState<{
    type: 'KICK' | 'MESSAGE';
    player: LivePlayer;
    reason: string;
  } | null>(null);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested && ['overview', 'console', 'players', 'agent', 'settings'].includes(requested)) {
      setTab(requested as TabKey);
    }
  }, []);

  const loadLogs = React.useCallback(async () => {
    try {
      const response = await api<{ lines: LogLine[] }>(`/servers/${id}/logs?limit=200`);
      setLogs(response.lines);
    } catch {
      // silencieux : la console affichera un etat vide
    }
  }, [id]);

  const loadPlayers = React.useCallback(async () => {
    try {
      const response = await api<{ players: LivePlayer[] }>(`/servers/${id}/players`);
      setPlayers(response.players);
    } catch {
      /* ignore */
    }
  }, [id]);

  const loadMetrics = React.useCallback(async () => {
    try {
      const response = await api<{ points: MetricPoint[] }>(`/servers/${id}/metrics?hours=6`);
      setMetrics(response.points);
    } catch {
      /* ignore */
    }
  }, [id]);

  const loadEvents = React.useCallback(async () => {
    try {
      const response = await api<{ events: EventRow[] }>(`/servers/${id}/events?limit=30`);
      setEvents(response.events);
    } catch {
      /* ignore */
    }
  }, [id]);

  const loadCommands = React.useCallback(async () => {
    try {
      const response = await api<{ commands: CommandRow[] }>(`/servers/${id}/commands`);
      setCommands(response.commands);
    } catch {
      /* ignore */
    }
  }, [id]);

  const loadResources = React.useCallback(async () => {
    setResourcesLoading(true);
    try {
      const response = await api<Resources>(`/servers/${id}/resources`);
      setResources(response);
    } catch (caught) {
      setResources({ available: false, reason: errorMessage(caught) });
    } finally {
      setResourcesLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    if (!server) return;
    // Ne charger que les donnees de l'onglet visible : la console, les joueurs
    // et les commandes ne sont pas necessaires a la vue d'ensemble.
    if (tab === 'overview') {
      void loadMetrics();
      void loadEvents();
      if (server.pterodactyl.linked) void loadResources();
      return;
    }
    if (tab === 'console') {
      void loadLogs();
      void loadCommands();
      return;
    }
    if (tab === 'players') {
      void loadPlayers();
      return;
    }
    if (tab === 'agent') {
      void loadPlayers();
    }
  }, [
    server?.id,
    server?.pterodactyl.linked,
    tab,
    loadLogs,
    loadPlayers,
    loadMetrics,
    loadEvents,
    loadCommands,
    loadResources,
  ]);

  const { connected } = useRealtime(
    {
      onConsoleLine: (payload) => {
        if (payload.serverId !== id) return;
        setLogs((current) => [...current.slice(-299), { stream: payload.stream, line: payload.line, at: payload.at }]);
      },
      onPlayers: (payload) => {
        if (payload.serverId === id) setPlayers(payload.players);
      },
      onMetrics: (payload) => {
        if (payload.serverId !== id) return;
        setMetrics((current) => [
          ...current.slice(-299),
          {
            at: new Date().toISOString(),
            cpu: payload.metrics.cpuPercent,
            ramMb: payload.metrics.ramMb,
            players: payload.metrics.players,
            fps: payload.metrics.fps,
          },
        ]);
      },
      onServerUpdated: () => void detail.reload(true),
      onCommandResult: () => void loadCommands(),
    },
    { serverId: id },
  );

  React.useEffect(() => {
    // Le temps reel livre deja les resultats ; le polling n'est qu'un filet de
    // securite lorsque la socket est indisponible, et jamais en arriere-plan.
    if (tab !== 'console' || connected) return undefined;
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadCommands();
    };
    const timer = window.setInterval(refresh, 8000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [tab, connected, loadCommands]);

  if (detail.loading && !server) {
    return (
      <div className="mx-auto max-w-3xl">
        <LoadingBlock label="Chargement du serveur…" />
      </div>
    );
  }

  if (!server) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          title="Serveur introuvable"
          description={detail.error ?? 'Il a peut-etre ete supprime.'}
          action={
            <Link href="/servers">
              <Button size="sm" variant="primary">
                Retour aux serveurs
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmLoading(true);
    try {
      await confirm.run();
      setConfirm(null);
    } catch (caught) {
      toast.error('Operation refusee', errorMessage(caught));
    } finally {
      setConfirmLoading(false);
    }
  };

  const power = (action: 'start' | 'stop' | 'restart' | 'kill') => {
    const labels = {
      start: 'Demarrer le serveur',
      stop: 'Arreter le serveur',
      restart: 'Redemarrer le serveur',
      kill: 'Forcer l’arret (kill)',
    };
    setConfirm({
      title: labels[action],
      body:
        action === 'kill'
          ? 'Le processus sera tue immediatement. Les joueurs seront deconnectes sans sauvegarde applicative.'
          : 'La commande est transmise a Pterodactyl. L’etat reel sera reconcilie automatiquement.',
      label: labels[action],
      danger: action === 'kill',
      run: async () => {
        await api(`/servers/${id}/power`, { method: 'POST', body: JSON.stringify({ action }) });
        toast.success('Commande transmise a Pterodactyl');
        await detail.reload(true);
      },
    });
  };

  const sendCommand = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!command.trim()) return;
    setSending(true);
    try {
      const response = await api<{ delivery: 'agent' | 'pterodactyl' }>(`/servers/${id}/console`, {
        method: 'POST',
        body: JSON.stringify({ command: command.trim() }),
      });
      setCommand('');
      toast.success(
        response.delivery === 'agent' ? 'Commande filee vers l’agent' : 'Commande envoyee via Pterodactyl',
        response.delivery === 'agent'
          ? 'Execution au prochain cycle de l’agent (quelques secondes).'
          : 'La console du panel a recu la commande.',
      );
      await loadCommands();
    } catch (caught) {
      toast.error('Commande non envoyee', errorMessage(caught));
    } finally {
      setSending(false);
    }
  };

  const dispatchPlayerAction = async () => {
    if (!playerAction) return;
    try {
      const payload =
        playerAction.type === 'KICK'
          ? { steamId: playerAction.player.steamId, reason: playerAction.reason || 'Decision administrative' }
          : { steamId: playerAction.player.steamId, text: playerAction.reason };
      await api(`/servers/${id}/commands`, {
        method: 'POST',
        body: JSON.stringify({ type: playerAction.type, payload }),
      });
      toast.success(
        playerAction.type === 'KICK' ? 'Expulsion filee' : 'Message file',
        'L’agent appliquera l’action et remontera le resultat.',
      );
      setPlayerAction(null);
      await loadCommands();
    } catch (caught) {
      toast.error('Action impossible', errorMessage(caught));
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/servers" className="inline-flex items-center gap-1.5 text-[11.5px] text-faint hover:text-muted">
            <ArrowLeft className="h-3.5 w-3.5" /> Serveurs
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-ink">{server.name}</h1>
            <StatusPill status={server.maintenance ? 'MAINTENANCE' : server.status} />
            <Badge tone={server.environment === 'PRODUCTION' ? 'accent' : 'muted'}>
              {ENVIRONMENT_LABELS[server.environment]}
            </Badge>
            <Badge tone={server.agent.online ? 'success' : 'muted'} dot>
              {server.agent.online ? 'Agent connecte' : 'Agent hors ligne'}
            </Badge>
          </div>
          <p className="mt-1 font-mono text-[10.5px] text-faint">
            {server.slug} · {server.ip ?? 'adresse inconnue'}
            {server.port ? `:${server.port}` : ''} · {server.region ?? 'region non definie'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('servers.power') ? (
            <>
              <Button size="sm" variant="secondary" disabled={!server.pterodactyl.linked} onClick={() => power('start')}>
                <Play className="h-3.5 w-3.5" /> Demarrer
              </Button>
              <Button size="sm" variant="secondary" disabled={!server.pterodactyl.linked} onClick={() => power('restart')}>
                <RotateCw className="h-3.5 w-3.5" /> Redemarrer
              </Button>
              <Button size="sm" variant="danger" disabled={!server.pterodactyl.linked} onClick={() => power('stop')}>
                <CircleStop className="h-3.5 w-3.5" /> Arreter
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => void detail.reload(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {!server.pterodactyl.linked && can('servers.power') ? (
        <InlineNotice tone="info" title="Alimentation disponible apres association">
          Aucun serveur Pterodactyl n’est associe : les boutons d’alimentation restent desactives. Aucun
          demarrage n’est simule.
        </InlineNotice>
      ) : null}

      <Tabs
        tabs={[
          { key: 'overview', label: "Vue d'ensemble" },
          { key: 'console', label: 'Console', count: logs.length },
          { key: 'players', label: 'Joueurs', count: players.length },
          { key: 'agent', label: 'Agent' },
          { key: 'settings', label: 'Parametres' },
        ]}
        value={tab}
        onChange={(key) => setTab(key as TabKey)}
      />

      {tab === 'overview' ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Joueurs"
              value={`${server.live.players}/${server.live.maxPlayers}`}
              hint={server.mapName ?? 'carte inconnue'}
              icon={<Users className="h-3.5 w-3.5" />}
              tone="accent"
            />
            <StatCard label="CPU" value={formatPercent(server.live.cpuPercent)} hint="Agent" icon={<Cpu className="h-3.5 w-3.5" />} />
            <StatCard
              label="RAM"
              value={server.live.ramMb ? `${formatNumber(server.live.ramMb)} Mo` : '—'}
              hint="Agent"
              icon={<HardDrive className="h-3.5 w-3.5" />}
            />
            <StatCard
              label="FPS serveur"
              value={server.live.fps ? formatNumber(Math.round(server.live.fps)) : '—'}
              hint="Mesure agent"
            />
            <StatCard
              label="Uptime"
              value={formatDuration(server.live.uptimeSec)}
              hint={server.region ?? 'region inconnue'}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Performance (6 h)"
                subtitle="Echantillons agents enregistres en base"
                action={<Badge tone="muted">{metrics.length} points</Badge>}
              />
              <CardBody>
                <PerformanceChart points={metrics} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Ressources Pterodactyl"
                subtitle="Lecture directe du panel"
                action={
                  <Button size="sm" variant="ghost" onClick={() => void loadResources()} loading={resourcesLoading}>
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                }
              />
              <CardBody className="space-y-2.5">
                {!server.pterodactyl.linked ? (
                  <InlineNotice tone="info">
                    Aucun serveur Pterodactyl associe. Renseignez un identifiant dans les parametres.
                  </InlineNotice>
                ) : resourcesLoading && !resources ? (
                  <LoadingBlock label="Lecture du panel…" />
                ) : resources && !resources.available ? (
                  <InlineNotice tone="warning" title="Ressources indisponibles">
                    {resources.reason}
                  </InlineNotice>
                ) : resources ? (
                  <div className="space-y-2 text-[12px]">
                    <Row label="Etat panel" value={resources.state ?? '—'} />
                    <Row label="CPU" value={formatPercent(resources.cpuPercent ?? null, 1)} />
                    <Row label="Memoire" value={formatBytes(resources.memoryBytes)} />
                    <Row label="Disque" value={formatBytes(resources.diskBytes)} />
                    <Row label="Reseau RX" value={formatBytes(resources.networkRxBytes)} />
                    <Row label="Reseau TX" value={formatBytes(resources.networkTxBytes)} />
                    <Row label="Uptime panel" value={formatDuration(Math.round((resources.uptimeMs ?? 0) / 1000))} />
                  </div>
                ) : null}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Evenements recents" subtitle="Journal serveur (agent, maintenance, erreurs)" />
            {events.length === 0 ? (
              <EmptyState
                title="Aucun evenement"
                description="Les connexions d’agent, crashs et erreurs Lua alimenteront cette chronologie."
                className="py-6"
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Gravite</Th>
                    <Th>Type</Th>
                    <Th>Message</Th>
                    <Th>Date</Th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.id}>
                      <Td>
                        <Badge
                          tone={
                            event.severity === 'CRITICAL'
                              ? 'danger'
                              : event.severity === 'WARNING'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {SEVERITY_LABELS[event.severity] ?? event.severity}
                        </Badge>
                      </Td>
                      <Td className="font-mono text-[10.5px]">{event.type}</Td>
                      <Td className="max-w-[520px]">{event.message}</Td>
                      <Td className="whitespace-nowrap">{formatRelative(event.at)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'console' ? (
        <div className="grid gap-3 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Console en direct"
              subtitle={
                server.agent.online
                  ? 'Livraison prioritaire par l’agent REDCORE'
                  : server.pterodactyl.linked
                    ? 'Agent hors ligne : livraison via Pterodactyl'
                    : 'Aucun chemin d’execution disponible'
              }
              action={<Badge tone={server.agent.online ? 'success' : 'warning'}>{server.agent.online ? 'Agent' : 'Panel'}</Badge>}
            />
            <div className="rc-console h-[360px] overflow-y-auto bg-void/70 p-3 rc-scroll-thin">
              {logs.length === 0 ? (
                <p className="text-faint">Aucune ligne de console enregistree.</p>
              ) : (
                logs.map((line, index) => (
                  <div key={line.id ?? index} className="flex gap-2">
                    <span className="shrink-0 text-faint/70">{new Date(line.at).toLocaleTimeString('fr-FR')}</span>
                    <span
                      className={
                        line.stream === 'ERROR'
                          ? 'text-danger'
                          : line.stream === 'COMMAND'
                            ? 'text-accent-bright'
                            : line.stream === 'SYSTEM'
                              ? 'text-info'
                              : 'text-muted'
                      }
                    >
                      {line.line}
                    </span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={sendCommand} className="flex items-center gap-2 border-t border-line p-3">
              <Terminal className="h-4 w-4 shrink-0 text-faint" />
              <Input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder={
                  can('servers.console.execute') ? 'Commande serveur (ex. status)' : 'Permission requise'
                }
                disabled={!can('servers.console.execute')}
                className="h-8.5 font-mono text-[12px]"
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={sending}
                disabled={!can('servers.console.execute') || !command.trim()}
              >
                <Send className="h-3.5 w-3.5" /> Envoyer
              </Button>
            </form>
          </Card>

          <Card>
            <CardHeader title="Commandes recentes" subtitle="Tracabilite et resultats agent" />
            {commands.length === 0 ? (
              <EmptyState title="Aucune commande" description="Les commandes envoyees apparaitront ici." className="py-6" />
            ) : (
              <ul className="divide-y divide-line/60">
                {commands.slice(0, 12).map((entry) => (
                  <li key={entry.id} className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] text-muted">{entry.type}</span>
                      <Badge
                        tone={
                          entry.status === 'DONE'
                            ? 'success'
                            : entry.status === 'FAILED'
                              ? 'danger'
                              : entry.status === 'DELIVERED'
                                ? 'info'
                                : 'muted'
                        }
                      >
                        {entry.status}
                      </Badge>
                    </div>
                    {entry.output ? (
                      <p className="mt-1 line-clamp-2 font-mono text-[10.5px] text-faint">{entry.output}</p>
                    ) : null}
                    {entry.error ? <p className="mt-1 text-[10.5px] text-danger">{entry.error}</p> : null}
                    <p className="mt-1 text-[10px] text-faint">{formatRelative(entry.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'players' ? (
        <Card>
          <CardHeader
            title="Joueurs connectes"
            subtitle="Instantane transmis par l’agent — positions collectees pour l’administration uniquement"
            action={<Badge tone="muted">{players.length} joueur(s)</Badge>}
          />
          {players.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Aucun joueur connecte"
              description="Cet instantane est vide tant que l’agent n’a pas transmis de liste."
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Joueur</Th>
                  <Th>Metier</Th>
                  <Th>Ping</Th>
                  <Th>Argent</Th>
                  <Th>Position</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.steamId}>
                    <Td>
                      <span className="text-[12.5px] text-ink">{player.name}</span>
                      <span className="mt-0.5 block font-mono text-[10px] text-faint">{player.steamId}</span>
                    </Td>
                    <Td>{player.job ?? '—'}</Td>
                    <Td>{player.ping !== null ? `${player.ping} ms` : '—'}</Td>
                    <Td>{player.money !== null ? formatNumber(player.money) : '—'}</Td>
                    <Td className="font-mono text-[10.5px]">
                      {player.position
                        ? `${Math.round(player.position.x)}, ${Math.round(player.position.y)}, ${Math.round(player.position.z)}`
                        : '—'}
                    </Td>
                    <Td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!can('players.action') || !server.agent.online}
                          onClick={() => setPlayerAction({ type: 'MESSAGE', player, reason: '' })}
                        >
                          Message
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={!can('players.action') || !server.agent.online}
                          onClick={() =>
                            setPlayerAction({ type: 'KICK', player, reason: 'Decision administrative' })
                          }
                        >
                          Kick
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {!server.agent.online ? (
            <div className="border-t border-line p-3">
              <InlineNotice tone="warning">
                Agent hors ligne : les actions administratives en jeu sont desactivees. Aucune action n’est
                simulee.
              </InlineNotice>
            </div>
          ) : null}
        </Card>
      ) : null}

      {tab === 'agent' ? (
        <div className="space-y-3">
          {!server.agent.online ? (
            <InlineNotice
              tone={server.agent.configured ? 'warning' : 'info'}
              title={server.agent.configured ? 'Aucun heartbeat recu' : 'Agent non configure'}
            >
              {server.agent.configured
                ? server.agent.lastSeenAt
                  ? `Dernier heartbeat ${formatRelative(server.agent.lastSeenAt)}. Le site ne recoit plus de signal du serveur de jeu.`
                  : 'Le jeton est configure, mais aucun heartbeat n’a encore ete recu.'
                : 'Aucun jeton agent actif : genere un jeton ci-dessous, puis renseigne les ConVars sur le serveur.'}
              <span className="mt-1 block">
                Ce n’est pas une panne du site : c’est l’addon qui doit contacter l’API. Verifie que le serveur
                GMod est demarre, que l’addon est charge et que <code className="font-mono text-ink">redcore_api_url</code>{' '}
                ne contient pas <code className="font-mono text-ink">/api</code>.
              </span>
            </InlineNotice>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Etat" value={server.agent.online ? 'Connecte' : 'Hors ligne'} hint={server.agent.version ?? 'version inconnue'} tone={server.agent.online ? 'success' : 'warning'} />
            <StatCard label="Dernier heartbeat" value={server.agent.lastSeenAt ? formatRelative(server.agent.lastSeenAt) : 'jamais'} hint={`Seuil hors ligne : ${server.agent.offlineAfterSec ?? 90} s`} />
            <StatCard label="Prefixe du jeton" value={server.agent.tokenPrefix ?? 'aucun'} hint="Seul un prefixe est conserve" icon={<KeyRound className="h-3.5 w-3.5" />} />
            <StatCard label="Fichiers detectes" value={formatNumber(players.length)} hint="Joueurs remontes" />
          </div>

          <Card>
            <CardHeader
              title="Diagnostic de connexion"
              subtitle="A executer en console serveur si le heartbeat reste absent"
            />
            <CardBody className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-[12px] leading-relaxed text-muted">
                <li>Verifie que le serveur GMod est demarre et que le dossier <code className="font-mono text-ink">addon/redcore</code> est charge.</li>
                <li>Dans <code className="font-mono text-ink">server.cfg</code>, renseigne l’URL publique sans <code className="font-mono text-ink">/api</code>, l’identifiant du serveur et le jeton.</li>
                <li>Redemarre le serveur ou execute <code className="font-mono text-ink">redcore_restart</code>, puis lance les deux commandes ci-dessous.</li>
              </ol>
              <CodeBlock>{`redcore_status
redcore_test`}</CodeBlock>
              <p className="text-[11.5px] leading-relaxed text-faint">
                <code className="font-mono text-ink">redcore_status</code> affiche la configuration, le dernier heartbeat et
                l’erreur HTTP eventuelle sans reveler le jeton. <code className="font-mono text-ink">redcore_test</code> envoie
                immediatement un heartbeat. Ces commandes sont disponibles a partir de l’addon 0.2.0.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Installer l’agent REDCORE"
              subtitle="Addon Lua serveur — obligatoire pour l’etat reel, la console et les actions en jeu"
              action={
                can('servers.agent') ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setConfirm({
                          title: 'Generer un nouveau jeton agent',
                          body: 'Le jeton actuel sera immediatement invalide. L’agent devra etre reconfigurer.',
                          label: 'Regenerer le jeton',
                          danger: true,
                          run: async () => {
                            const response = await api<{ agentToken: string }>(`/servers/${id}/agent-token`, {
                              method: 'POST',
                            });
                            setTokenModal(response.agentToken);
                            await detail.reload(true);
                          },
                        })
                      }
                    >
                      Regenerer
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={!server.agent.configured}
                      onClick={() =>
                        setConfirm({
                          title: 'Revoquer le jeton agent',
                          body: 'L’agent ne pourra plus transmettre de donnees jusqu’a la creation d’un nouveau jeton.',
                          label: 'Revoquer',
                          danger: true,
                          run: async () => {
                            await api(`/servers/${id}/agent-token`, { method: 'DELETE' });
                            toast.success('Jeton agent revoque');
                            await detail.reload(true);
                          },
                        })
                      }
                    >
                      Revoquer
                    </Button>
                  </div>
                ) : null
              }
            />
            <CardBody className="space-y-3">
              <p className="text-[12px] leading-relaxed text-muted">
                Deposez le dossier <code className="font-mono text-ink">addon/redcore</code> dans
                <code className="ml-1 font-mono text-ink">garrysmod/addons/</code> du serveur, puis renseignez
                ces ConVars dans la configuration serveur :
              </p>
              <CodeBlock>{`redcore_api_url   "${apiBaseUrl || 'https://redcore.bl-host.site'}"
redcore_server_id "${server.id}"
redcore_token     "rcag_••••••••••••••••••••••••"`}</CodeBlock>
              <InlineNotice tone="info" title="URL a utiliser depuis le serveur Garry’s Mod">
                Utilisez l’URL publique du site, sans <code className="font-mono">/api</code> :
                l’addon ajoute lui-meme le chemin <code className="font-mono">/api/agent</code>. Le port 4000
                ne concerne que l’API locale de developpement.
              </InlineNotice>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void detail.reload(true)}><RefreshCw className="h-3.5 w-3.5" /> Actualiser l’etat</Button>
                <CopyButton value={`redcore_server_id "${server.id}"`} label="Copier l’identifiant" />
                <CopyButton value={apiBaseUrl || 'https://redcore.bl-host.site'} label="Copier l’URL API" />
              </div>
              <InlineNotice tone="info" title="Le jeton ne circule jamais vers les clients">
                L’addon lit les ConVars cote serveur (fichier <code>server.cfg</code>) et signe chaque requete
                avec les en-tetes <code>x-redcore-server</code> / <code>x-redcore-token</code>. Un client ne
                recoit jamais ce secret. Pour les deploiements Lua, ajoutez
                <code className="ml-1 font-mono">redcore_allow_lua 1</code> uniquement apres validation.
              </InlineNotice>
            </CardBody>
          </Card>
        </div>
      ) : null}

      {tab === 'settings' ? (
        <ServerSettings
          server={server}
          onSaved={() => void detail.reload(true)}
          onDelete={() =>
            setConfirm({
              title: 'Supprimer le serveur',
              body: `Cette action supprime definitivement ${server.name}, son historique de console, ses metriques et ses sessions joueurs.`,
              label: 'Supprimer definitivement',
              danger: true,
              run: async () => {
                await api(`/servers/${id}`, { method: 'DELETE' });
                toast.success('Serveur supprime');
                router.push('/servers');
              },
            })
          }
          onMaintenance={async (next) => {
            try {
              await api(`/servers/${id}`, {
                method: 'PATCH',
                body: JSON.stringify({ maintenance: next }),
              });
              toast.success(next ? 'Serveur en maintenance' : 'Maintenance terminee');
              await detail.reload(true);
            } catch (caught) {
              toast.error('Modification impossible', errorMessage(caught));
            }
          }}
          readOnly={!can('servers.manage')}
        />
      ) : null}

      <Modal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.body}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button
              size="sm"
              variant={confirm?.danger ? 'danger' : 'primary'}
              loading={confirmLoading}
              onClick={() => void runConfirm()}
            >
              {confirm?.label ?? 'Confirmer'}
            </Button>
          </>
        }
      >
        <InlineNotice tone={confirm?.danger ? 'danger' : 'info'}>
          Cette action est journalisee dans le journal d’audit.
        </InlineNotice>
      </Modal>

      <Modal
        open={Boolean(tokenModal)}
        onClose={() => setTokenModal(null)}
        title="Nouveau jeton agent"
        description="Il ne sera plus affiche apres fermeture."
        footer={
          <Button size="sm" variant="primary" onClick={() => setTokenModal(null)}>
            J’ai conserve le jeton
          </Button>
        }
      >
        {tokenModal ? (
          <div className="space-y-3">
            <InlineNotice tone="warning" title="Remplacez immediatement l’ancien jeton">
              Mettez a jour la ConVar <code>redcore_token</code> puis redemarrez le serveur de jeu.
            </InlineNotice>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-void/70 p-3">
              <code className="break-all font-mono text-[11.5px] text-accent-bright">{tokenModal}</code>
              <CopyButton value={tokenModal} label="" />
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(playerAction)}
        onClose={() => setPlayerAction(null)}
        title={playerAction?.type === 'KICK' ? 'Expulser le joueur' : 'Envoyer un message'}
        description={
          playerAction?.type === 'KICK'
            ? `${playerAction?.player.name} sera deconnecte par l’agent.`
            : `Message affiche au joueur ${playerAction?.player.name ?? ''}.`
        }
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setPlayerAction(null)}>
              Annuler
            </Button>
            <Button
              size="sm"
              variant={playerAction?.type === 'KICK' ? 'danger' : 'primary'}
              onClick={() => void dispatchPlayerAction()}
            >
              {playerAction?.type === 'KICK' ? 'Expulser' : 'Envoyer'}
            </Button>
          </>
        }
      >
        <Field label={playerAction?.type === 'KICK' ? 'Motif' : 'Message'} required>
          <Textarea
            value={playerAction?.reason ?? ''}
            onChange={(event) =>
              setPlayerAction((current) => (current ? { ...current, reason: event.target.value } : current))
            }
            placeholder={playerAction?.type === 'KICK' ? 'Motif de l’expulsion…' : 'Message au joueur…'}
            className="min-h-20"
          />
        </Field>
      </Modal>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line/50 pb-1.5 last:border-0">
      <span className="text-faint">{label}</span>
      <span className="font-mono text-[11.5px] text-muted">{value}</span>
    </div>
  );
}

function PerformanceChart({ points }: { points: MetricPoint[] }): React.ReactElement {
  if (points.length === 0) {
    return (
      <div className="flex h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-line text-center">
        <p className="text-[12.5px] text-faint">Aucune metrique enregistree sur les 6 dernieres heures.</p>
        <p className="mt-1 text-[11px] text-faint/80">Les echantillons agents alimentent ce graphique.</p>
      </div>
    );
  }

  const width = 720;
  const height = 200;
  const padding = { top: 12, right: 10, bottom: 20, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const max = 100;

  const coords = points
    .map((point, index) => {
      const cpu = point.cpu;
      if (cpu === null) return null;
      const x = padding.left + (points.length <= 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
      const y = padding.top + innerH - (Math.min(max, Math.max(0, cpu)) / max) * innerH;
      return { x, y };
    })
    .filter((point): point is { x: number; y: number } => point !== null);

  const path = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  const area =
    coords.length > 0
      ? `${path} L ${coords[coords.length - 1]?.x} ${padding.top + innerH} L ${coords[0]?.x} ${padding.top + innerH} Z`
      : '';

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="CPU du serveur sur 6 heures">
        <defs>
          <linearGradient id="server-cpu" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <line
            key={ratio}
            x1={padding.left}
            x2={width - padding.right}
            y1={padding.top + innerH * ratio}
            y2={padding.top + innerH * ratio}
            stroke="#232936"
            strokeDasharray={ratio === 1 ? undefined : '3 5'}
          />
        ))}
        {area ? <path d={area} fill="url(#server-cpu)" /> : null}
        {path ? <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth="1.8" /> : null}
        <text x={padding.left - 8} y={padding.top + 4} textAnchor="end" fontSize="9" fill="#6d7789">
          100
        </text>
        <text x={padding.left - 8} y={padding.top + innerH + 3} textAnchor="end" fontSize="9" fill="#6d7789">
          0
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-accent" /> CPU (%)
        </span>
        <span className="text-faint">
          {points.length} echantillons · derniere valeur {formatPercent(points[points.length - 1]?.cpu ?? null)}
        </span>
      </div>
    </div>
  );
}

function ServerSettings({
  server,
  onSaved,
  onDelete,
  onMaintenance,
  readOnly,
}: {
  server: ServerView;
  onSaved: () => void;
  onDelete: () => void;
  onMaintenance: (next: boolean) => Promise<void>;
  readOnly: boolean;
}): React.ReactElement {
  const toast = useToast();
  const [form, setForm] = React.useState({
    name: server.name,
    environment: server.environment,
    maxPlayers: String(server.maxPlayers),
    ip: server.ip ?? '',
    port: server.port ? String(server.port) : '',
    region: server.region ?? '',
    description: server.description ?? '',
    pterodactylIdentifier: server.pterodactyl.identifier ?? '',
  });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setForm({
      name: server.name,
      environment: server.environment,
      maxPlayers: String(server.maxPlayers),
      ip: server.ip ?? '',
      port: server.port ? String(server.port) : '',
      region: server.region ?? '',
      description: server.description ?? '',
      pterodactylIdentifier: server.pterodactyl.identifier ?? '',
    });
  }, [server]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api(`/servers/${server.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name.trim(),
          environment: form.environment,
          maxPlayers: Number.parseInt(form.maxPlayers, 10) || server.maxPlayers,
          ip: form.ip.trim(),
          port: form.port.trim() ? Number.parseInt(form.port, 10) : undefined,
          region: form.region.trim(),
          description: form.description.trim(),
          pterodactylIdentifier: form.pterodactylIdentifier.trim(),
        }),
      });
      toast.success('Serveur mis a jour');
      onSaved();
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Configuration" subtitle="Identite et association Pterodactyl" />
        <CardBody>
          <form onSubmit={save} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nom" required>
                <Input value={form.name} disabled={readOnly} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Environnement">
                <Select
                  value={form.environment}
                  disabled={readOnly}
                  onChange={(e) => setForm({ ...form, environment: e.target.value as typeof form.environment })}
                >
                  <option value="PRODUCTION">Production</option>
                  <option value="STAGING">Preproduction</option>
                  <option value="TEST">Test</option>
                  <option value="DEV">Developpement</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="IP / hote" className="sm:col-span-2">
                <Input value={form.ip} disabled={readOnly} onChange={(e) => setForm({ ...form, ip: e.target.value })} />
              </Field>
              <Field label="Port">
                <Input value={form.port} disabled={readOnly} onChange={(e) => setForm({ ...form, port: e.target.value })} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Slots">
                <Input
                  type="number"
                  value={form.maxPlayers}
                  disabled={readOnly}
                  onChange={(e) => setForm({ ...form, maxPlayers: e.target.value })}
                />
              </Field>
              <Field label="Region">
                <Input value={form.region} disabled={readOnly} onChange={(e) => setForm({ ...form, region: e.target.value })} />
              </Field>
              <Field label="Identifiant Pterodactyl">
                <Input
                  value={form.pterodactylIdentifier}
                  disabled={readOnly}
                  onChange={(e) => setForm({ ...form, pterodactylIdentifier: e.target.value })}
                />
              </Field>
            </div>

            <Field label="Description">
              <Textarea
                value={form.description}
                disabled={readOnly}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="min-h-16"
              />
            </Field>

            {!readOnly ? (
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="primary" loading={saving}>
                  Enregistrer
                </Button>
              </div>
            ) : null}
          </form>
        </CardBody>
      </Card>

      <div className="space-y-3">
        <Card>
          <CardHeader title="Maintenance" subtitle="Bloque les alertes d’agent et signale l’intervention" />
          <CardBody>
            <Switch
              checked={server.maintenance}
              onChange={(next) => void onMaintenance(next)}
              disabled={readOnly}
              label="Mode maintenance"
              description="Le statut est force en maintenance. Les agents continuent de remonter leurs donnees."
            />
          </CardBody>
        </Card>

        <Card className="border-danger/25">
          <CardHeader title="Zone sensible" subtitle="Suppression definitive" action={<Wrench className="h-4 w-4 text-danger/70" />} />
          <CardBody className="space-y-2">
            <p className="text-[11.5px] leading-relaxed text-faint">
              La suppression retire le serveur, sa console, ses metriques et ses sessions. Les joueurs restent
              dans l’annuaire global.
            </p>
            <Button size="sm" variant="danger" disabled={readOnly} onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5" /> Supprimer ce serveur
            </Button>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
