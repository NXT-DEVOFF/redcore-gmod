'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Pause,
  Play,
  RefreshCw,
  ScrollText,
  Search,
  Terminal,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { formatDateTime, formatNumber, formatRelative, SEVERITY_LABELS } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Select,
  StatCard,
  Tabs,
  Td,
  Th,
} from '@/components/ui';

interface LogLine {
  id?: string;
  serverId: string;
  serverName: string;
  stream: string;
  line: string;
  at: string;
  suspicious?: boolean;
}

interface LogEvent {
  id: string;
  serverId: string;
  serverName: string;
  type: string;
  severity: string;
  message: string;
  at: string;
}

interface Summary {
  logs24h: number;
  errors24h: number;
  events24h: number;
  critical24h: number;
  servers: { id: string; name: string; status: string; lastSeenAt: string | null }[];
}

const STREAMS = ['SERVER', 'AGENT', 'SYSTEM', 'COMMAND', 'ERROR'];

export default function LogsPage(): React.ReactElement {
  const [serverId, setServerId] = React.useState('');
  const [stream, setStream] = React.useState('');
  const [errorsOnly, setErrorsOnly] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [tab, setTab] = React.useState<'console' | 'events'>('console');
  const [lines, setLines] = React.useState<LogLine[]>([]);
  const [paused, setPaused] = React.useState(false);
  const [liveCount, setLiveCount] = React.useState(0);
  const consoleRef = React.useRef<HTMLDivElement | null>(null);
  const pausedRef = React.useRef(paused);
  pausedRef.current = paused;

  const summary = useAsync<Summary>(() => api<Summary>('/logs/summary'), []);
  const list = useAsync<{
    total: number;
    page: number;
    pageSize: number;
    streams: Record<string, number>;
    lines: LogLine[];
  }>(
    () =>
      api(
        `/logs?page=${page}&pageSize=150${serverId ? `&serverId=${serverId}` : ''}${
          stream ? `&stream=${stream}` : ''
        }${errorsOnly ? '&errorsOnly=true' : ''}${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`,
      ),
    [page, serverId, stream, errorsOnly, debounced],
  );
  const events = useAsync<{ events: LogEvent[] }>(() => api('/logs/events?limit=80'), []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  React.useEffect(() => {
    if (list.data) setLines([...list.data.lines].reverse());
  }, [list.data]);

  useRealtime({
    onConsoleLine: (payload) => {
      if (pausedRef.current) return;
      if (serverId && payload.serverId !== serverId) return;
      if (stream && payload.stream !== stream) return;
      if (errorsOnly && payload.stream !== 'ERROR' && !/error|erreur|lua|stack/i.test(payload.line)) return;
      if (debounced && !payload.line.toLowerCase().includes(debounced.toLowerCase())) return;
      const server = summary.data?.servers.find((entry) => entry.id === payload.serverId);
      setLines((current) => [
        ...current.slice(-499),
        {
          serverId: payload.serverId,
          serverName: server?.name ?? 'Serveur',
          stream: payload.stream,
          line: payload.line,
          at: payload.at,
        },
      ]);
      setLiveCount((count) => count + 1);
    },
  });

  React.useEffect(() => {
    if (!paused && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [lines, paused]);

  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const suspiciousLines = lines.filter((line) => line.suspicious || line.stream === 'ERROR');

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Systeme</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <ScrollText className="h-5 w-5 text-accent-bright" /> Journaux serveur
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Console agregee, erreurs Lua et evenements critiques de tous les agents, en direct.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void list.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Recharger
          </Button>
          <Button
            size="sm"
            variant={paused ? 'primary' : 'secondary'}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {paused ? 'Reprendre' : 'Mettre en pause'}
          </Button>
        </div>
      </div>

      {summary.error ? <InlineNotice tone="danger">{summary.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Lignes sur 24 h"
          value={summary.data ? formatNumber(summary.data.logs24h) : '—'}
          hint={`${formatNumber(liveCount)} recue(s) en direct`}
          icon={<Terminal className="h-3.5 w-3.5" />}
        />
        <StatCard
          label="Erreurs sur 24 h"
          value={summary.data ? formatNumber(summary.data.errors24h) : '—'}
          hint="Lua, erreurs systeme"
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          tone={summary.data && summary.data.errors24h > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="Evenements 24 h"
          value={summary.data ? formatNumber(summary.data.events24h) : '—'}
          hint={`${summary.data?.critical24h ?? 0} critique(s)`}
        />
        <StatCard
          label="Agents suivis"
          value={String(summary.data?.servers.length ?? '—')}
          hint="Tous environnements"
        />
      </div>

      <Tabs
        tabs={[
          { key: 'console', label: 'Console', count: lines.length },
          { key: 'events', label: 'Evenements', count: events.data?.events.length ?? 0 },
        ]}
        value={tab}
        onChange={(key) => setTab(key as 'console' | 'events')}
      />

      {tab === 'console' ? (
        <>
          <Card>
            <CardBody className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Serveur">
                <Select
                  value={serverId}
                  onChange={(event) => {
                    setServerId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Tous les serveurs</option>
                  {(summary.data?.servers ?? []).map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Flux">
                <Select
                  value={stream}
                  onChange={(event) => {
                    setStream(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Tous les flux</option>
                  {STREAMS.map((entry) => (
                    <option key={entry} value={entry}>
                      {entry}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Recherche" className="xl:col-span-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Texte, erreur, addon…"
                    className="pl-8"
                  />
                </div>
              </Field>
              <label className="flex items-center gap-2 text-[11.5px] text-muted">
                <input
                  type="checkbox"
                  checked={errorsOnly}
                  onChange={(event) => {
                    setErrorsOnly(event.target.checked);
                    setPage(1);
                  }}
                />
                Erreurs uniquement
              </label>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Flux de console"
              subtitle="Les lignes arrivent par l’agent REDCORE. Les lignes rouges sont des erreurs ou des traces suspectes."
              action={
                <Badge tone={paused ? 'warning' : 'success'} dot>
                  {paused ? 'En pause' : 'Direct'}
                </Badge>
              }
            />
            <div
              ref={consoleRef}
              className="rc-console h-[480px] overflow-y-auto bg-void/80 p-3 rc-scroll-thin"
            >
              {list.loading && lines.length === 0 ? (
                <p className="text-faint">Chargement…</p>
              ) : lines.length === 0 ? (
                <p className="text-faint">
                  Aucune ligne pour ces filtres. Les agents transmettent leur console toutes les 5 secondes.
                </p>
              ) : (
                lines.map((line, index) => (
                  <div key={line.id ?? `${line.at}-${index}`} className="flex gap-2">
                    <span className="shrink-0 text-faint/70">{new Date(line.at).toLocaleTimeString('fr-FR')}</span>
                    <span className="shrink-0 text-[10px] uppercase text-faint/60">{line.serverName}</span>
                    <span
                      className={
                        line.stream === 'ERROR' || line.suspicious
                          ? 'text-danger'
                          : line.stream === 'SYSTEM'
                            ? 'text-info'
                            : line.stream === 'COMMAND'
                              ? 'text-accent-bright'
                              : 'text-muted'
                      }
                    >
                      {line.line}
                    </span>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between border-t border-line px-3 py-2">
              <p className="text-[10.5px] text-faint">
                {list.data ? `${list.data.total} ligne(s) en base · page ${list.data.page}/${totalPages}` : '—'}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Precedent
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          </Card>

          {suspiciousLines.length > 0 ? (
            <InlineNotice tone="warning" title="Lignes suspectes visibles">
              {suspiciousLines.length} ligne(s) de cette page contiennent une erreur ou une trace Lua.
              Consultez le serveur concerne pour la pile d’appel complete.
            </InlineNotice>
          ) : null}
        </>
      ) : (
        <Card>
          <CardHeader
            title="Evenements critiques"
            subtitle="Crashs, erreurs Lua, agents hors ligne et maintenances."
            action={<Badge tone="muted">{events.data?.events.length ?? 0}</Badge>}
          />
          {events.loading && !events.data ? (
            <LoadingBlock />
          ) : (events.data?.events ?? []).length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5" />}
              title="Aucun evenement"
              description="Les agents remontent les erreurs et evenements critiques des qu’ils se produisent."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <Th>Gravite</Th>
                    <Th>Type</Th>
                    <Th>Serveur</Th>
                    <Th>Message</Th>
                    <Th>Date</Th>
                  </tr>
                </thead>
                <tbody>
                  {(events.data?.events ?? []).map((event) => (
                    <tr key={event.id} className="border-t border-line/60">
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
                      <Td className="text-[11.5px]">{event.serverName}</Td>
                      <Td className="max-w-[520px]">
                        <span className="text-[11.5px] text-muted">{event.message}</span>
                      </Td>
                      <Td className="whitespace-nowrap text-[11px]">
                        <span title={formatDateTime(event.at)}>{formatRelative(event.at)}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-line px-3 py-2 text-[10.5px] text-faint">
            Retention des journaux : {summary.data?.servers.length ? '14 jours' : '14 jours'} ·{' '}
            <Link href="/servers" className="text-accent-bright hover:underline">
              ouvrir les serveurs
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
