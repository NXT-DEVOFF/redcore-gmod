'use client';

import * as React from 'react';
import Link from 'next/link';
import { RefreshCw, Send, Server as ServerIcon, Terminal } from 'lucide-react';
import type { ServerView } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  InlineNotice,
  Input,
  LoadingBlock,
  Select,
} from '@/components/ui';
import { StatusPill } from '@/components/status-pill';
import { formatRelative } from '@/lib/format';

interface LogLine {
  id?: string;
  stream: string;
  line: string;
  at: string;
}

interface CommandRow {
  id: string;
  type: string;
  status: string;
  output: string | null;
  error: string | null;
  createdAt: string;
}

export default function ConsolePage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const serversQuery = useAsync<{ servers: ServerView[] }>(() => api<{ servers: ServerView[] }>('/servers'));

  const servers = serversQuery.data?.servers ?? [];
  const [serverId, setServerId] = React.useState('');
  const [logs, setLogs] = React.useState<LogLine[]>([]);
  const [commands, setCommands] = React.useState<CommandRow[]>([]);
  const [command, setCommand] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [loadingLogs, setLoadingLogs] = React.useState(false);

  React.useEffect(() => {
    if (!serverId && servers.length > 0) setServerId(servers[0]!.id);
  }, [servers, serverId]);

  const selected = servers.find((server) => server.id === serverId) ?? null;

  const loadLogs = React.useCallback(async () => {
    if (!serverId) return;
    setLoadingLogs(true);
    try {
      const response = await api<{ lines: LogLine[] }>(`/servers/${serverId}/logs?limit=200`);
      setLogs(response.lines);
    } catch {
      setLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  }, [serverId]);

  const loadCommands = React.useCallback(async () => {
    if (!serverId) return;
    try {
      const response = await api<{ commands: CommandRow[] }>(`/servers/${serverId}/commands`);
      setCommands(response.commands);
    } catch {
      setCommands([]);
    }
  }, [serverId]);

  React.useEffect(() => {
    setLogs([]);
    void loadLogs();
    void loadCommands();
  }, [serverId, loadLogs, loadCommands]);

  useRealtime(
    {
      onConsoleLine: (payload) => {
        if (payload.serverId !== serverId) return;
        setLogs((current) => [...current.slice(-299), { stream: payload.stream, line: payload.line, at: payload.at }]);
      },
      onCommandResult: () => void loadCommands(),
    },
    { serverId: serverId || undefined },
  );

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!serverId || !command.trim()) return;
    setSending(true);
    try {
      const response = await api<{ delivery: 'agent' | 'pterodactyl' }>(`/servers/${serverId}/console`, {
        method: 'POST',
        body: JSON.stringify({ command: command.trim() }),
      });
      setCommand('');
      toast.success(
        response.delivery === 'agent' ? 'Commande filee vers l’agent' : 'Commande envoyee via Pterodactyl',
      );
      await loadCommands();
    } catch (caught) {
      toast.error('Commande non envoyee', errorMessage(caught));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Execution</p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">Console</h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Chaque commande emprunte le chemin reel disponible : agent REDCORE en priorite, puis Pterodactyl.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={serverId} onChange={(event) => setServerId(event.target.value)} className="w-60">
            {servers.length === 0 ? <option value="">Aucun serveur</option> : null}
            {servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.name}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" onClick={() => void loadLogs()} loading={loadingLogs}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {serversQuery.error ? <InlineNotice tone="danger">{serversQuery.error}</InlineNotice> : null}

      {serversQuery.loading && servers.length === 0 ? (
        <LoadingBlock />
      ) : servers.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ServerIcon className="h-5 w-5" />}
            title="Aucun serveur a piloter"
            description="Creez un serveur et connectez son agent pour ouvrir une console reelle."
            action={
              <Link href="/servers?new=1">
                <Button size="sm" variant="primary">
                  Ajouter un serveur
                </Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          {selected ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5">
              <StatusPill status={selected.maintenance ? 'MAINTENANCE' : selected.status} />
              <span className="text-[12.5px] font-medium text-ink">{selected.name}</span>
              <Badge tone={selected.agent.online ? 'success' : 'warning'}>
                {selected.agent.online ? 'Agent connecte' : 'Agent hors ligne'}
              </Badge>
              <Badge tone={selected.pterodactyl.linked ? 'info' : 'muted'}>
                {selected.pterodactyl.linked ? 'Pterodactyl associe' : 'Pterodactyl non associe'}
              </Badge>
              <span className="ml-auto text-[10.5px] text-faint">
                {selected.agent.lastSeenAt ? `Dernier heartbeat ${formatRelative(selected.agent.lastSeenAt)}` : 'Jamais vu'}
              </span>
            </div>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Sortie serveur"
                subtitle={selected?.agent.online ? 'Flux agent en direct' : 'Historique enregistre'}
                action={<Badge tone="muted">{logs.length} lignes</Badge>}
              />
              <div className="rc-console h-[420px] overflow-y-auto bg-void/70 p-3 rc-scroll-thin">
                {logs.length === 0 ? (
                  <p className="text-faint">Aucune ligne enregistree pour ce serveur.</p>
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
              <form onSubmit={send} className="flex items-center gap-2 border-t border-line p-3">
                <Terminal className="h-4 w-4 shrink-0 text-faint" />
                <Input
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder={can('servers.console.execute') ? 'Commande serveur…' : 'Permission servers.console.execute requise'}
                  disabled={!can('servers.console.execute') || !selected}
                  className="h-8.5 font-mono text-[12px]"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  loading={sending}
                  disabled={!can('servers.console.execute') || !command.trim() || !selected}
                >
                  <Send className="h-3.5 w-3.5" /> Executer
                </Button>
              </form>
            </Card>

            <Card>
              <CardHeader title="Executions recentes" subtitle="Statut et sortie renvoyes par l’agent" />
              {commands.length === 0 ? (
                <EmptyState title="Aucune execution" description="Les commandes envoyees sont tracees ici." className="py-8" />
              ) : (
                <ul className="divide-y divide-line/60">
                  {commands.slice(0, 14).map((entry) => (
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
                      {entry.output ? <p className="mt-1 line-clamp-2 font-mono text-[10.5px] text-faint">{entry.output}</p> : null}
                      {entry.error ? <p className="mt-1 text-[10.5px] text-danger">{entry.error}</p> : null}
                      <p className="mt-1 text-[10px] text-faint">{formatRelative(entry.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
