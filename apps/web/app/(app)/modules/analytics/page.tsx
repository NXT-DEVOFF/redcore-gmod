'use client';

import * as React from 'react';
import {
  Activity,
  Clock,
  Coins,
  Download,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, apiUrl, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { AreaChart } from '@/components/charts';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  InlineNotice,
  LoadingBlock,
  Select,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';

interface AnalyticsData {
  range: { days: number; since: string; serverId: string | null };
  kpis: {
    sessions: number;
    uniquePlayers: number;
    playtimeHours: number;
    avgSessionMinutes: number;
    newPlayers: number;
    returningPlayers: number;
    transactions: number;
    volume: number;
    peakPlayers: number;
  };
  series: Array<{
    day: string;
    sessions: number;
    uniquePlayers: number;
    playtimeHours: number;
    newPlayers: number;
    transactions: number;
    volume: number;
    avgPlayers: number;
    peakPlayers: number;
    luaErrors: number;
  }>;
  servers: Array<{
    id: string;
    name: string;
    environment: string;
    uniquePlayers: number;
    sessions: number;
    playtimeHours: number;
    peakPlayers: number;
  }>;
  jobs: Array<{ job: string; hours: number }>;
  sanctions: { total: number; byType: Array<{ type: string; count: number }> };
  generatedAt: string;
}

export default function AnalyticsPage(): React.ReactElement {
  const [days, setDays] = React.useState(30);
  const [serverId, setServerId] = React.useState('');
  const servers = useAsync<{ servers: Array<{ id: string; name: string }> }>(() => api('/servers'), []);
  const data = useAsync<AnalyticsData>(
    () =>
      api(
        `/analytics?days=${days}${serverId ? `&serverId=${encodeURIComponent(serverId)}` : ''}`,
      ),
    [days, serverId],
  );

  const points = (data.data?.series ?? []).map((row) => ({
    at: row.day,
    sessions: row.sessions,
    uniquePlayers: row.uniquePlayers,
    newPlayers: row.newPlayers,
    playtimeHours: row.playtimeHours,
    volume: row.volume,
  }));
  const kpis = data.data?.kpis;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Activity className="h-5 w-5 text-accent-bright" /> Analytics
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Frequentation, retention et economie calculees a partir des sessions et metriques persistees.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Periode">
            <Select value={String(days)} onChange={(event) => setDays(Number(event.target.value))} className="w-32">
              <option value="7">7 jours</option>
              <option value="30">30 jours</option>
              <option value="90">90 jours</option>
              <option value="365">1 an</option>
            </Select>
          </Field>
          <Field label="Serveur">
            <Select value={serverId} onChange={(event) => setServerId(event.target.value)} className="w-52">
              <option value="">Tous les serveurs</option>
              {(servers.data?.servers ?? []).map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          <a
            href={apiUrl(`/analytics/export.csv?days=${days}${serverId ? `&serverId=${encodeURIComponent(serverId)}` : ''}`)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-[12.5px] text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </a>
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      {data.loading && !data.data ? <LoadingBlock /> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Joueurs uniques" value={String(kpis?.uniquePlayers ?? '—')} hint={`${days} jours`} tone="accent" icon={<Users className="h-3.5 w-3.5" />} />
        <StatCard label="Sessions" value={String(kpis?.sessions ?? '—')} hint={`Duree moyenne ${kpis?.avgSessionMinutes ?? 0} min`} icon={<Activity className="h-3.5 w-3.5" />} />
        <StatCard label="Heures de jeu" value={String(kpis?.playtimeHours ?? '—')} hint={`Pic ${kpis?.peakPlayers ?? 0} joueurs`} tone="success" icon={<Clock className="h-3.5 w-3.5" />} />
        <StatCard label="Nouveaux joueurs" value={String(kpis?.newPlayers ?? '—')} hint={`${kpis?.returningPlayers ?? 0} revenus`} tone="info" icon={<UserPlus className="h-3.5 w-3.5" />} />
      </div>

      <Card>
        <CardHeader
          title="Frequentation quotidienne"
          subtitle="Sessions, joueurs uniques et nouveaux comptes par jour."
          action={<Badge tone="muted">{points.length} jour(s)</Badge>}
        />
        <CardBody>
          <AreaChart
            points={points}
            series={[
              { key: 'sessions', label: 'Sessions', color: 'var(--color-accent)' },
              { key: 'uniquePlayers', label: 'Joueurs uniques', color: '#4d9fff' },
              { key: 'newPlayers', label: 'Nouveaux', color: '#2ecc71' },
            ]}
          />
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Comparaison des serveurs" subtitle="Sessions et joueurs uniques sur la periode." />
          {data.loading && !data.data ? (
            <LoadingBlock />
          ) : (data.data?.servers ?? []).length === 0 ? (
            <EmptyState title="Aucun serveur" description="Aucune session enregistree sur la periode." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Serveur</Th>
                  <Th>Joueurs</Th>
                  <Th>Sessions</Th>
                  <Th>Heures</Th>
                  <Th>Pic</Th>
                </tr>
              </thead>
              <tbody>
                {(data.data?.servers ?? []).map((server) => (
                  <tr key={server.id}>
                    <Td>
                      <span className="text-[12px] text-ink">{server.name}</span>
                      <span className="mt-0.5 block text-[10px] text-faint">{server.environment}</span>
                    </Td>
                    <Td>{server.uniquePlayers}</Td>
                    <Td>{server.sessions}</Td>
                    <Td>{server.playtimeHours}</Td>
                    <Td>{server.peakPlayers}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card>
          <CardHeader title="Metiers et sanctions" subtitle="Temps de jeu cumule et volume de sanctions." />
          <CardBody className="space-y-4">
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">Metiers les plus joues</p>
              {(data.data?.jobs ?? []).length === 0 ? (
                <p className="text-[12px] text-faint">Aucun temps de metier enregistre.</p>
              ) : (
                <div className="space-y-1">
                  {(data.data?.jobs ?? []).map((job) => (
                    <div key={job.job} className="flex items-center justify-between rounded border border-line bg-base/30 px-2 py-1.5">
                      <span className="truncate text-[11.5px] text-muted">{job.job}</span>
                      <span className="font-mono text-[10.5px] text-faint">{job.hours} h</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">Sanctions sur la periode</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="muted">{data.data?.sanctions.total ?? 0} au total</Badge>
                {(data.data?.sanctions.byType ?? []).map((entry) => (
                  <Badge key={entry.type} tone="warning">{entry.type} · {entry.count}</Badge>
                ))}
              </div>
            </div>
            {(data.data?.kpis.transactions ?? 0) > 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-line bg-base/30 px-2.5 py-2">
                <Coins className="h-4 w-4 text-accent-bright" />
                <span className="text-[11.5px] text-muted">
                  {data.data?.kpis.transactions} transaction(s) · volume {data.data?.kpis.volume}
                </span>
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Qualite de service" subtitle="Erreurs Lua et charge moyenne par jour." />
        <CardBody>
          <AreaChart
            points={points}
            series={[{ key: 'playtimeHours', label: 'Heures de jeu', color: '#f5a524' }]}
            height={180}
          />
          {data.data ? (
            <p className="mt-2 text-[10.5px] text-faint">
              Dernier calcul : {formatRelative(data.data.generatedAt)} · erreurs Lua cumulees{' '}
              {data.data.series.reduce((total, row) => total + row.luaErrors, 0)}.
            </p>
          ) : null}
        </CardBody>
      </Card>

      {data.error ? null : data.data ? null : <InlineNotice tone="info">{errorMessage(data.error)}</InlineNotice>}
    </div>
  );
}
