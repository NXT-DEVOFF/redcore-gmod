'use client';

import * as React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  Code2,
  Coins,
  Download,
  Flame,
  FolderOpen,
  Map as MapIcon,
  Package,
  Plus,
  Radar,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Sparkles,
  Ticket,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api, apiUrl, errorMessage } from '@/lib/api';

/** N'accepte que les liens externes http(s) : bloque javascript:, data: et file:. */
function safeExternalUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}
import { formatDateTime, formatRelative } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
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
  Modal,
  Select,
  StatCard,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

type Mode =
  | 'monitor'
  | 'map'
  | 'heatmap'
  | 'tickets'
  | 'investigations'
  | 'economy'
  | 'darkrp'
  | 'addons'
  | 'studio'
  | 'ai'
  | 'deployments';

const META: Record<Mode, { title: string; eyebrow: string; subtitle: string; icon: React.ReactNode }> = {
  monitor: {
    title: 'Player Monitor',
    eyebrow: 'Commandement',
    subtitle: 'Joueurs connectes, activite recente et sante des agents.',
    icon: <Radar className="h-5 w-5" />,
  },
  map: {
    title: 'Carte Live',
    eyebrow: 'Commandement',
    subtitle: 'Positions reelles envoyees par les agents, sans fond de carte invente.',
    icon: <MapIcon className="h-5 w-5" />,
  },
  heatmap: {
    title: 'Heatmap',
    eyebrow: 'Commandement',
    subtitle: 'Densite de frequentation calculee a partir des positions persistees.',
    icon: <Flame className="h-5 w-5" />,
  },
  tickets: {
    title: 'Tickets',
    eyebrow: 'Moderation',
    subtitle: 'Reports en jeu, support web, attribution et historique des reponses.',
    icon: <Ticket className="h-5 w-5" />,
  },
  investigations: {
    title: "Centre d'investigation",
    eyebrow: 'Moderation',
    subtitle: 'Dossiers horodates, preuves et notes internes.',
    icon: <Search className="h-5 w-5" />,
  },
  economy: {
    title: 'Economie',
    eyebrow: 'DarkRP',
    subtitle: 'Transactions observees par l’agent : entrees, depenses et joueurs les plus actifs.',
    icon: <Coins className="h-5 w-5" />,
  },
  darkrp: {
    title: 'DarkRP',
    eyebrow: 'DarkRP',
    subtitle: 'Metiers, salaires et charges utiles. La synchronisation distante reste une operation separee.',
    icon: <Briefcase className="h-5 w-5" />,
  },
  addons: {
    title: 'Addons',
    eyebrow: 'DarkRP',
    subtitle: 'Inventaire des addons declares par les serveurs connectes.',
    icon: <Package className="h-5 w-5" />,
  },
  studio: {
    title: 'Studio Lua',
    eyebrow: 'Developpement',
    subtitle: 'Extraits versionnes, analyse lexicale et relecture avant deploiement.',
    icon: <Code2 className="h-5 w-5" />,
  },
  ai: {
    title: 'Assistant IA',
    eyebrow: 'Developpement',
    subtitle: 'Assistant Garry’s Mod / Lua, branché sur la clé IA configurée dans les parametres.',
    icon: <Sparkles className="h-5 w-5" />,
  },
  deployments: {
    title: 'Deploiements',
    eyebrow: 'Developpement',
    subtitle: 'Demandes, approbation et suivi. Aucune execution distante n’est simulee.',
    icon: <Rocket className="h-5 w-5" />,
  },
};

export default function OperationsWorkspace({ mode }: { mode: Mode }): React.ReactElement {
  const meta = META[mode];
  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">{meta.eyebrow}</p>
        <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
          <span className="text-accent-bright">{meta.icon}</span> {meta.title}
        </h1>
        <p className="mt-0.5 text-[12px] text-faint">{meta.subtitle}</p>
      </div>
      {mode === 'monitor' ? (
        <MonitorView />
      ) : mode === 'map' ? (
        <MapView />
      ) : mode === 'heatmap' ? (
        <HeatmapView />
      ) : mode === 'tickets' ? (
        <TicketsView />
      ) : mode === 'investigations' ? (
        <InvestigationsView />
      ) : mode === 'economy' ? (
        <EconomyView />
      ) : mode === 'darkrp' ? (
        <DarkrpView />
      ) : mode === 'addons' ? (
        <AddonsView />
      ) : mode === 'studio' ? (
        <StudioView />
      ) : mode === 'ai' ? (
        <AssistantView />
      ) : (
        <DeploymentsView />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ monitor */

interface LivePosition {
  x: number;
  y: number;
  z: number;
}

interface LivePlayer {
  steamId: string;
  name: string;
  job?: string | null;
  ping?: number | null;
  money?: number | null;
  health?: number | null;
  isStaff?: boolean;
  position?: LivePosition | null;
  serverId: string;
  serverName: string;
}

interface MonitorEvent {
  id: string;
  serverName: string;
  type: string;
  severity: string;
  message: string;
  createdAt: string;
}

interface MonitorData {
  players: LivePlayer[];
  servers: Array<{ id: string; name: string; connected: boolean; map: string | null; players: LivePlayer[] }>;
  events: MonitorEvent[];
  stats: { serversOnline: number; playersOnline: number; staffOnline: number; maxPlayers: number; map: string | null };
}

function MonitorView(): React.ReactElement {
  const data = useAsync<MonitorData>(() => api<MonitorData>('/monitor'), []);
  const [query, setQuery] = React.useState('');
  const [server, setServer] = React.useState('');

  React.useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void data.reload(true);
    };
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [data.reload]);

  const players = (data.data?.players ?? []).filter(
    (player) =>
      (!server || player.serverId === server) &&
      (!query || `${player.name} ${player.steamId} ${player.job ?? ''}`.toLowerCase().includes(query.toLowerCase())),
  );

  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Serveurs connectes" value={`${data.data?.stats.serversOnline ?? '—'}`} hint="Agents vus < 90 s" tone="success" />
        <StatCard label="Joueurs" value={`${data.data?.stats.playersOnline ?? '—'}`} hint={`Capacite ${data.data?.stats.maxPlayers ?? '—'}`} tone="accent" />
        <StatCard label="Staff en jeu" value={`${data.data?.stats.staffOnline ?? '—'}`} hint="Selon les permissions agent" />
        <StatCard label="Carte active" value={data.data?.stats.map ?? '—'} hint="Dernier serveur connecte" />
      </div>

      <Card>
        <CardHeader
          title="Joueurs en direct"
          subtitle="Les positions proviennent des agents ; actualisation automatique toutes les 15 s."
          action={
            <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
              <RefreshCw className="h-3.5 w-3.5" /> Actualiser
            </Button>
          }
        />
        <CardBody className="grid gap-2 border-b border-line sm:grid-cols-2">
          <Field label="Recherche">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, SteamID, metier…" className="pl-8" />
            </div>
          </Field>
          <Field label="Serveur">
            <Select value={server} onChange={(event) => setServer(event.target.value)}>
              <option value="">Tous les serveurs</option>
              {(data.data?.servers ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </Select>
          </Field>
        </CardBody>
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : players.length === 0 ? (
          <EmptyState icon={<Radar className="h-5 w-5" />} title="Aucun joueur visible" description="Aucun agent connecte ne remonte de joueur pour ces filtres." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Joueur</Th>
                <Th>Serveur</Th>
                <Th>Metier</Th>
                <Th>Ping</Th>
                <Th>Argent</Th>
                <Th>Vie</Th>
                <Th>Position</Th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => (
                <tr key={`${player.serverId}:${player.steamId}`}>
                  <Td>
                    <span className="flex items-center gap-2 text-[12.5px] text-ink">
                      {player.name}
                      {player.isStaff ? <Badge tone="accent">Staff</Badge> : null}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-faint">{player.steamId}</span>
                  </Td>
                  <Td className="text-[11.5px]">{player.serverName}</Td>
                  <Td className="text-[11.5px]">{player.job ?? '—'}</Td>
                  <Td className="text-[11.5px]">{player.ping ?? '—'} ms</Td>
                  <Td className="text-[11.5px]">{player.money === undefined || player.money === null ? '—' : `$${player.money}`}</Td>
                  <Td className="text-[11.5px]">{player.health ?? '—'}</Td>
                  <Td className="font-mono text-[10.5px] text-faint">
                    {player.position ? `${Math.round(player.position.x)}, ${Math.round(player.position.y)}, ${Math.round(player.position.z)}` : '—'}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Activite recente" subtitle="Evenements persistes par les agents" action={<Badge tone="muted">{data.data?.events.length ?? 0}</Badge>} />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.events ?? []).length === 0 ? (
          <EmptyState icon={<Activity className="h-5 w-5" />} title="Aucun evenement" description="Les connexions, erreurs Lua et alertes agent apparaitront ici." />
        ) : (
          <CardBody className="space-y-2">
            {(data.data?.events ?? []).map((event) => (
              <div key={event.id} className="flex items-start gap-3 rounded-lg border border-line bg-base/30 p-2.5">
                <Badge tone={event.severity === 'CRITICAL' ? 'danger' : event.severity === 'WARNING' ? 'warning' : 'muted'}>{event.type}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-muted">{event.message}</p>
                  <p className="mt-0.5 text-[10.5px] text-faint">
                    {event.serverName} · {formatRelative(event.createdAt)}
                  </p>
                </div>
              </div>
            ))}
          </CardBody>
        )}
      </Card>
    </>
  );
}

/* ---------------------------------------------------------------------- map */

interface MapServer {
  id: string;
  name: string;
  map: string | null;
  connected: boolean;
  players: Array<{
    steamId: string;
    name: string;
    job: string | null;
    isStaff: boolean;
    health: number | null;
    position: LivePosition | null;
    track: LivePosition[];
  }>;
}

function MapView(): React.ReactElement {
  const data = useAsync<{ servers: MapServer[]; generatedAt: string }>(() => api('/map'), []);
  const [selectedId, setSelectedId] = React.useState('');
  const [jobFilter, setJobFilter] = React.useState('');
  const [query, setQuery] = React.useState('');
  const selected = data.data?.servers.find((entry) => entry.id === selectedId) ?? data.data?.servers.find((entry) => entry.connected) ?? data.data?.servers[0];
  const allPoints = selected?.players ?? [];
  const jobs = [...new Set(allPoints.map((player) => player.job).filter((job): job is string => Boolean(job)))].sort();
  const points = allPoints.filter(
    (player) =>
      (!jobFilter || player.job === jobFilter) &&
      (!query || `${player.name} ${player.steamId}`.toLowerCase().includes(query.toLowerCase())),
  );
  const xs = allPoints.map((point) => point.position?.x ?? 0);
  const ys = points.map((point) => point.position?.y ?? 0);
  const minX = Math.min(...xs, -100);
  const maxX = Math.max(...xs, 100);
  const minY = Math.min(...ys, -100);
  const maxY = Math.max(...ys, 100);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const x = (value: number) => ((value - minX) / spanX) * 680 + 20;
  const y = (value: number) => 340 - ((value - minY) / spanY) * 320;

  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <Card>
        <CardHeader
          title="Positions live"
          subtitle={data.data ? `Instantane du ${formatDateTime(data.data.generatedAt)} · ${points.length} joueur(s) geolocalise(s)` : 'Chargement…'}
          action={
            <div className="flex items-center gap-2">
              <Select value={selected?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)} className="w-52">
                {(data.data?.servers ?? []).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} {entry.connected ? '' : '(hors ligne)'}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          }
        />
        <CardBody className="flex flex-wrap items-end gap-2 border-b border-line">
          <Field label="Metier">
            <Select value={jobFilter} onChange={(event) => setJobFilter(event.target.value)} className="w-44">
              <option value="">Tous les metiers</option>
              {jobs.map((job) => (
                <option key={job} value={job}>{job}</option>
              ))}
            </Select>
          </Field>
          <Field label="Recherche">
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom, SteamID…" className="w-52" />
          </Field>
          <Badge tone="muted">{points.length} / {allPoints.length} joueur(s)</Badge>
        </CardBody>
        <CardBody>
          {data.loading && !data.data ? (
            <LoadingBlock />
          ) : !selected ? (
            <EmptyState title="Aucun serveur" description="Configurez un serveur et connectez son agent." />
          ) : points.length === 0 ? (
            <EmptyState icon={<MapIcon className="h-5 w-5" />} title="Aucune position" description="L’agent n’a pas encore envoye de joueur avec une position. La carte n’est pas simulee." />
          ) : (
            <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
              <div className="overflow-hidden rounded-xl border border-line bg-void/60">
                <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[11px] text-faint">
                  <span>{selected.map ?? 'Carte inconnue'} · coordonnees monde</span>
                  <span>X {Math.round(minX)} → {Math.round(maxX)} · Y {Math.round(minY)} → {Math.round(maxY)}</span>
                </div>
                <svg viewBox="0 0 720 360" className="h-auto w-full" role="img" aria-label="Carte des positions joueurs">
                  <defs>
                    <pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
                      <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect width="720" height="360" fill="url(#grid)" />
                  {points.map((player) =>
                    player.track.length > 1 ? (
                      <polyline
                        key={`track-${player.steamId}`}
                        points={player.track
                          .map((point) => `${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`)
                          .join(' ')}
                        fill="none"
                        stroke={player.isStaff ? '#f59e0b' : 'var(--color-accent)'}
                        strokeWidth="1"
                        opacity="0.28"
                      />
                    ) : null,
                  )}
                  {points.map((player) =>
                    player.position ? (
                      <g key={player.steamId}>
                        <circle cx={x(player.position.x)} cy={y(player.position.y)} r={player.isStaff ? 5 : 4} fill={player.isStaff ? '#f59e0b' : 'var(--color-accent)'} opacity="0.9" />
                        <text x={x(player.position.x) + 7} y={y(player.position.y) + 3} fill="#94a3b8" fontSize="9">
                          {player.name.slice(0, 18)}
                        </text>
                      </g>
                    ) : null,
                  )}
                </svg>
              </div>
              <div className="space-y-2">
                {points.map((player) => (
                  <div key={player.steamId} className="rounded-lg border border-line bg-base/30 px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] text-ink">{player.name}</span>
                      {player.isStaff ? <Badge tone="warning">Staff</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-faint">
                      {player.job ?? 'Sans metier'} · {player.health ?? '—'} PV
                    </p>
                    <p className="font-mono text-[10px] text-faint">
                      {player.position ? `${Math.round(player.position.x)}, ${Math.round(player.position.y)}` : 'position indisponible'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>
      <InlineNotice tone="info" title="Plan technique derive des positions">
        Le fond est une grille metrique construite uniquement avec les coordonnees envoyees par Garry’s Mod ;
        aucune image de carte n’est inventee. Les traces representent les dix derniers points de chaque joueur.
      </InlineNotice>
    </>
  );
}

/* ------------------------------------------------------------------ heatmap */

interface HeatmapMap {
  serverId: string;
  serverName: string;
  map: string | null;
  sampleCount: number;
  grid: number;
  cells: Array<{ row: number; col: number; count: number }>;
  latestAt: string | null;
}

function HeatmapView(): React.ReactElement {
  const [hours, setHours] = React.useState(24);
  const [serverId, setServerId] = React.useState('');
  const data = useAsync<{ hours: number; sampleCount: number; maps: HeatmapMap[] }>(
    () => api(`/heatmap?hours=${hours}${serverId ? `&serverId=${encodeURIComponent(serverId)}` : ''}`),
    [hours, serverId],
  );
  const maps = data.data?.maps ?? [];
  const max = Math.max(1, ...maps.flatMap((entry) => entry.cells.map((cell) => cell.count)));

  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <Card>
        <CardHeader
          title="Densite de positions"
          subtitle="Chaque echantillon represente une position reelle enregistree par l’agent."
          action={<Badge tone="muted">{data.data?.sampleCount ?? 0} echantillon(s)</Badge>}
        />
        <CardBody className="flex flex-wrap items-end gap-2 border-b border-line">
          <Field label="Periode">
            <Select value={String(hours)} onChange={(event) => setHours(Number(event.target.value))} className="w-36">
              <option value="6">6 heures</option>
              <option value="24">24 heures</option>
              <option value="72">3 jours</option>
              <option value="168">7 jours</option>
            </Select>
          </Field>
          <Field label="Serveur">
            <Select value={serverId} onChange={(event) => setServerId(event.target.value)} className="w-56">
              <option value="">Tous</option>
              {maps.map((entry) => (
                <option key={entry.serverId} value={entry.serverId}>
                  {entry.serverName}
                </option>
              ))}
            </Select>
          </Field>
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
        </CardBody>
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : maps.length === 0 ? (
          <EmptyState icon={<Flame className="h-5 w-5" />} title="Aucune donnee" description="Les positions sont persistees toutes les 60 secondes lorsqu’un agent est connecte." />
        ) : (
          <CardBody className="space-y-5">
            {maps.map((entry) => {
              const grid = Array.from({ length: entry.grid * entry.grid }, () => 0);
              for (const cell of entry.cells) grid[cell.row * entry.grid + cell.col] = cell.count;
              return (
                <div key={`${entry.serverId}:${entry.map}`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[12.5px] font-medium text-ink">{entry.serverName}</p>
                      <p className="text-[10.5px] text-faint">
                        {entry.map ?? 'Carte inconnue'} · {entry.sampleCount} positions
                        {entry.latestAt ? ` · dernier echantillon ${formatRelative(entry.latestAt)}` : ''}
                      </p>
                    </div>
                    <Badge tone="accent">Pic {max}</Badge>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-line bg-void/60 p-2">
                    <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${entry.grid}, minmax(0, 1fr))` }}>
                      {grid.map((count, index) => (
                        <div
                          key={index}
                          title={`${count} passage(s)`}
                          className="aspect-square rounded-[1px]"
                          style={{ backgroundColor: count ? `rgb(var(--color-accent-rgb) / ${0.12 + (count / max) * 0.88})` : 'rgba(148,163,184,0.08)' }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </CardBody>
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ tickets */

interface TicketRow {
  id: string;
  number: number;
  subject: string;
  category: string;
  status: string;
  priority: string;
  createdByLabel: string;
  serverName: string | null;
  messageCount: number;
  updatedAt: string;
  lastMessage: string | null;
}

const TICKET_TONES: Record<string, 'danger' | 'warning' | 'success' | 'info' | 'muted'> = {
  OPEN: 'warning',
  IN_PROGRESS: 'info',
  WAITING: 'muted',
  RESOLVED: 'success',
  CLOSED: 'muted',
  URGENT: 'danger',
  HIGH: 'warning',
  NORMAL: 'info',
  LOW: 'muted',
};

function TicketsView(): React.ReactElement {
  const toast = useToast();
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({ subject: '', category: 'GENERAL', priority: 'NORMAL', body: '' });
  const [saving, setSaving] = React.useState(false);
  const data = useAsync<{ total: number; page: number; pageSize: number; tickets: TicketRow[]; stats: Record<string, number> }>(
    () => api(`/tickets?page=${page}&pageSize=30${status ? `&status=${status}` : ''}`),
    [page, status],
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api('/tickets', {
        method: 'POST',
        body: JSON.stringify({ ...form, subject: form.subject.trim(), body: form.body.trim() || undefined }),
      });
      toast.success('Ticket cree');
      setCreateOpen(false);
      setForm({ subject: '', category: 'GENERAL', priority: 'NORMAL', body: '' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ouverts" value={String(data.data?.stats.open ?? '—')} tone="warning" />
        <StatCard label="En cours" value={String(data.data?.stats.inProgress ?? '—')} tone="info" />
        <StatCard label="En attente joueur" value={String(data.data?.stats.waiting ?? '—')} />
        <StatCard label="Resolus" value={String(data.data?.stats.resolved ?? '—')} tone="success" />
      </div>
      <Card>
        <CardHeader
          title="Boite de reception"
          subtitle="Les reports /report en jeu arrivent ici avec le nom du joueur."
          action={
            <div className="flex items-center gap-2">
              <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="w-40">
                <option value="">Tous les statuts</option>
                <option value="OPEN">Ouverts</option>
                <option value="IN_PROGRESS">En cours</option>
                <option value="WAITING">En attente</option>
                <option value="RESOLVED">Resolus</option>
                <option value="CLOSED">Fermes</option>
              </Select>
              <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Nouveau
              </Button>
            </div>
          }
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.tickets ?? []).length === 0 ? (
          <EmptyState icon={<Ticket className="h-5 w-5" />} title="Aucun ticket" description="Les reports joueurs et les demandes creees par le staff apparaitront ici." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>Sujet</Th>
                <Th>Priorite</Th>
                <Th>Statut</Th>
                <Th>Auteur</Th>
                <Th>Messages</Th>
                <Th>Mis a jour</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(data.data?.tickets ?? []).map((ticket) => (
                <tr key={ticket.id}>
                  <Td className="font-mono text-[10.5px] text-faint">#{ticket.number}</Td>
                  <Td>
                    <span className="block max-w-[340px] truncate text-[12px] text-ink">{ticket.subject}</span>
                    <span className="block text-[10px] text-faint">{ticket.category}{ticket.serverName ? ` · ${ticket.serverName}` : ''}</span>
                  </Td>
                  <Td><Badge tone={TICKET_TONES[ticket.priority] ?? 'muted'}>{ticket.priority}</Badge></Td>
                  <Td><Badge tone={TICKET_TONES[ticket.status] ?? 'muted'}>{ticket.status}</Badge></Td>
                  <Td className="text-[11.5px]">{ticket.createdByLabel}</Td>
                  <Td className="text-[11.5px]">{ticket.messageCount}</Td>
                  <Td className="whitespace-nowrap text-[11px] text-faint">{formatRelative(ticket.updatedAt)}</Td>
                  <Td><Button size="sm" variant="ghost" onClick={() => setSelectedId(ticket.id)}>Ouvrir</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex items-center justify-between border-t border-line px-3 py-2">
          <p className="text-[11px] text-faint">Page {page} · {data.data?.total ?? 0} ticket(s)</p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Precedent</Button>
            <Button size="sm" variant="ghost" disabled={page * 30 >= (data.data?.total ?? 0)} onClick={() => setPage((value) => value + 1)}>Suivant</Button>
          </div>
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouveau ticket" footer={<><Button size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>Annuler</Button><Button size="sm" variant="primary" loading={saving} onClick={() => void submit(new Event('submit') as unknown as React.FormEvent)}>Creer</Button></>}>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Sujet" required><Input required value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Categorie"><Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{['GENERAL', 'IN_GAME', 'PLAYER_REPORT', 'BUG', 'APPEAL', 'BILLING'].map((entry) => <option key={entry}>{entry}</option>)}</Select></Field>
            <Field label="Priorite"><Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((entry) => <option key={entry}>{entry}</option>)}</Select></Field>
          </div>
          <Field label="Message initial"><Textarea value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} className="min-h-24" /></Field>
        </form>
      </Modal>

      {selectedId ? <TicketDetail id={selectedId} onClose={() => setSelectedId(null)} /> : null}
    </>
  );
}

interface TicketDetailData {
  ticket: TicketRow & {
    messages: Array<{ id: string; authorLabel: string; body: string; internal: boolean; createdAt: string }>;
    assignee: { id: string; displayName: string } | null;
    player: { id: string; steamId: string; name: string } | null;
  };
}

function TicketDetail({ id, onClose }: { id: string; onClose: () => void }): React.ReactElement {
  const toast = useToast();
  const data = useAsync<TicketDetailData>(() => api(`/tickets/${id}`), [id]);
  const [reply, setReply] = React.useState('');
  const [internal, setInternal] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const ticket = data.data?.ticket;

  const send = async () => {
    if (!reply.trim()) return;
    setSending(true);
    try {
      await api(`/tickets/${id}/messages`, { method: 'POST', body: JSON.stringify({ body: reply.trim(), internal }) });
      setReply('');
      await data.reload(true);
    } catch (caught) {
      toast.error('Envoi impossible', errorMessage(caught));
    } finally {
      setSending(false);
    }
  };

  const changeStatus = async (status: string) => {
    try {
      await api(`/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await data.reload(true);
    } catch (caught) {
      toast.error('Statut non modifie', errorMessage(caught));
    }
  };

  return (
    <Modal open onClose={onClose} title={ticket ? `Ticket #${ticket.number} · ${ticket.subject}` : 'Ticket'} description={ticket ? `${ticket.category} · ${ticket.createdByLabel}` : undefined} wide>
      {data.loading && !data.data ? <LoadingBlock /> : data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : ticket ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TICKET_TONES[ticket.priority] ?? 'muted'}>{ticket.priority}</Badge>
            <Select value={ticket.status} onChange={(event) => void changeStatus(event.target.value)} className="w-44">
              {['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'].map((entry) => <option key={entry}>{entry}</option>)}
            </Select>
            {ticket.player ? <span className="font-mono text-[10.5px] text-faint">{ticket.player.name} · {ticket.player.steamId}</span> : null}
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-line bg-base/30 p-3 rc-scroll-thin">
            {ticket.messages.map((message) => (
              <div key={message.id} className={`rounded-lg border p-2.5 ${message.internal ? 'border-warning/30 bg-warning-soft/20' : 'border-line bg-surface'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-ink">{message.authorLabel}</span>
                  <span className="text-[10px] text-faint">{formatDateTime(message.createdAt)}{message.internal ? ' · note interne' : ''}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-[12px] text-muted">{message.body}</p>
              </div>
            ))}
          </div>
          <Field label="Reponse">
            <Textarea value={reply} onChange={(event) => setReply(event.target.value)} className="min-h-20" />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-[11.5px] text-muted"><input type="checkbox" checked={internal} onChange={(event) => setInternal(event.target.checked)} /> Note interne</label>
            <Button size="sm" variant="primary" loading={sending} onClick={() => void send()}><Send className="h-3.5 w-3.5" /> Envoyer</Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/* ------------------------------------------------------------- investigations */

interface CaseRow {
  id: string;
  reference: string;
  title: string;
  summary: string;
  status: string;
  priority: string;
  entryCount: number;
  lastEntryAt: string | null;
  updatedAt: string;
}

function InvestigationsView(): React.ReactElement {
  const toast = useToast();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState({ title: '', summary: '', priority: 'NORMAL' });
  const [saving, setSaving] = React.useState(false);
  const data = useAsync<{ total: number; cases: CaseRow[] }>(() => api('/investigations?pageSize=60'), []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api('/investigations', {
        method: 'POST',
        body: JSON.stringify({ title: form.title.trim(), summary: form.summary.trim(), priority: form.priority }),
      });
      toast.success('Dossier cree');
      setCreateOpen(false);
      setForm({ title: '', summary: '', priority: 'NORMAL' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <Card>
        <CardHeader title="Dossiers" subtitle="Chaque dossier possede une reference unique et une chronologie d’entrees." action={<Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}><Plus className="h-3.5 w-3.5" /> Nouveau dossier</Button>} />
        {data.loading && !data.data ? <LoadingBlock /> : (data.data?.cases ?? []).length === 0 ? (
          <EmptyState icon={<Search className="h-5 w-5" />} title="Aucun dossier" description="Ouvrez un dossier pour consigner des faits, preuves et decisions." />
        ) : (
          <Table>
            <thead><tr><Th>Reference</Th><Th>Titre</Th><Th>Priorite</Th><Th>Statut</Th><Th>Entrees</Th><Th>Mise a jour</Th><Th /></tr></thead>
            <tbody>
              {(data.data?.cases ?? []).map((entry) => (
                <tr key={entry.id}>
                  <Td className="font-mono text-[10.5px] text-faint">{entry.reference}</Td>
                  <Td><span className="block max-w-[360px] truncate text-[12px] text-ink">{entry.title}</span><span className="block max-w-[360px] truncate text-[10px] text-faint">{entry.summary}</span></Td>
                  <Td><Badge tone={entry.priority === 'CRITICAL' ? 'danger' : entry.priority === 'HIGH' ? 'warning' : 'muted'}>{entry.priority}</Badge></Td>
                  <Td><Badge tone={entry.status === 'OPEN' ? 'warning' : entry.status === 'RESOLVED' ? 'success' : 'info'}>{entry.status}</Badge></Td>
                  <Td className="text-[11.5px]">{entry.entryCount}</Td>
                  <Td className="text-[11px] text-faint">{formatRelative(entry.updatedAt)}</Td>
                  <Td><Button size="sm" variant="ghost" onClick={() => setSelectedId(entry.id)}>Ouvrir</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nouveau dossier" footer={<><Button size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>Annuler</Button><Button size="sm" variant="primary" loading={saving} onClick={() => void submit(new Event('submit') as unknown as React.FormEvent)}>Creer</Button></>}>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Titre" required><Input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
          <Field label="Resume initial" required><Textarea required value={form.summary} onChange={(event) => setForm({ ...form, summary: event.target.value })} className="min-h-24" /></Field>
          <Field label="Priorite"><Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].map((entry) => <option key={entry}>{entry}</option>)}</Select></Field>
        </form>
      </Modal>
      {selectedId ? <CaseDetail id={selectedId} onClose={() => setSelectedId(null)} /> : null}
    </>
  );
}

interface CaseDetailData {
  case: CaseRow & {
    entries: Array<{ id: string; kind: string; body: string; url: string | null; author: string | null; createdAt: string }>;
  };
}

function CaseDetail({ id, onClose }: { id: string; onClose: () => void }): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('investigations.manage');
  const data = useAsync<CaseDetailData>(() => api(`/investigations/${id}`), [id]);
  const access = useAsync<{
    access: Array<{ userId: string; label: string; email: string; level: string; source: string }>;
    users: Array<{ id: string; label: string; email: string }>;
  }>(() => api(`/investigations/${id}/access`), [id]);
  const [entry, setEntry] = React.useState('');
  const [kind, setKind] = React.useState('NOTE');
  const [saving, setSaving] = React.useState(false);
  const [accessUser, setAccessUser] = React.useState('');
  const [accessLevel, setAccessLevel] = React.useState('VIEW');
  const [accessSaving, setAccessSaving] = React.useState(false);
  const dossier = data.data?.case;

  const downloadPdf = async () => {
    try {
      const response = await fetch(apiUrl(`/investigations/${id}/export.pdf`), { credentials: 'include' });
      if (!response.ok) throw new Error(`Export refuse (HTTP ${response.status}).`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${dossier?.reference ?? 'dossier'}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      toast.error('Export impossible', errorMessage(caught));
    }
  };

  const grantAccess = async () => {
    if (!accessUser) return;
    setAccessSaving(true);
    try {
      await api(`/investigations/${id}/access`, {
        method: 'POST',
        body: JSON.stringify({ userId: accessUser, level: accessLevel }),
      });
      setAccessUser('');
      await access.reload(true);
      toast.success('Acces accorde');
    } catch (caught) {
      toast.error('Ajout impossible', errorMessage(caught));
    } finally {
      setAccessSaving(false);
    }
  };

  const revokeAccess = async (userId: string) => {
    try {
      await api(`/investigations/${id}/access/${userId}`, { method: 'DELETE' });
      await access.reload(true);
    } catch (caught) {
      toast.error('Retrait impossible', errorMessage(caught));
    }
  };

  const addEntry = async () => {
    if (!entry.trim()) return;
    setSaving(true);
    try {
      await api(`/investigations/${id}/entries`, { method: 'POST', body: JSON.stringify({ kind, body: entry.trim() }) });
      setEntry('');
      await data.reload(true);
    } catch (caught) {
      toast.error('Ajout impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={dossier ? `${dossier.reference} · ${dossier.title}` : 'Dossier'} description={dossier?.summary} wide>
      {data.loading && !data.data ? <LoadingBlock /> : data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : dossier ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2"><Badge tone="info">{dossier.status}</Badge><Badge tone={dossier.priority === 'CRITICAL' ? 'danger' : 'warning'}>{dossier.priority}</Badge></div>
            <Button size="sm" variant="secondary" onClick={() => void downloadPdf()}><Download className="h-3.5 w-3.5" /> Export PDF</Button>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-line bg-base/30 p-3 rc-scroll-thin">
            {dossier.entries.map((item) => (
              <div key={item.id} className="rounded-lg border border-line bg-surface p-2.5">
                <div className="flex items-center justify-between gap-2"><Badge tone="muted">{item.kind}</Badge><span className="text-[10px] text-faint">{formatDateTime(item.createdAt)} · {item.author ?? 'staff'}</span></div>
                <p className="mt-1 whitespace-pre-wrap text-[12px] text-muted">{item.body}</p>
                {safeExternalUrl(item.url) ? <a className="mt-1 block truncate text-[11px] text-accent-bright" href={safeExternalUrl(item.url)} target="_blank" rel="noopener noreferrer">{item.url}</a> : null}
              </div>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
            <Field label="Type"><Select value={kind} onChange={(event) => setKind(event.target.value)}>{['NOTE', 'LOG', 'EVIDENCE', 'COMMENT'].map((item) => <option key={item}>{item}</option>)}</Select></Field>
            <Field label="Nouvelle entree"><Textarea value={entry} onChange={(event) => setEntry(event.target.value)} className="min-h-20" /></Field>
          </div>
          <div className="flex justify-end"><Button size="sm" variant="primary" loading={saving} onClick={() => void addEntry()}>Ajouter au dossier</Button></div>

          <div className="rounded-lg border border-line bg-base/30 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-medium text-ink">Acces nominatifs</p>
              <Badge tone="muted">{access.data?.access.length ?? 0} personne(s)</Badge>
            </div>
            <div className="mt-2 space-y-1">
              {(access.data?.access ?? []).map((person) => (
                <div key={person.userId} className="flex items-center justify-between gap-2 rounded border border-line bg-surface px-2 py-1.5">
                  <div className="min-w-0">
                    <span className="block truncate text-[11.5px] text-ink">{person.label}</span>
                    <span className="block truncate text-[10px] text-faint">{person.email || person.source}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge tone={person.level === 'EDIT' ? 'info' : 'muted'}>{person.level}</Badge>
                    {canManage && person.source === 'GRANT' ? (
                      <Button size="sm" variant="ghost" onClick={() => void revokeAccess(person.userId)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            {canManage ? (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Field label="Ajouter">
                  <Select value={accessUser} onChange={(event) => setAccessUser(event.target.value)} className="w-56">
                    <option value="">Selectionner un compte</option>
                    {(access.data?.users ?? [])
                      .filter((user) => !(access.data?.access ?? []).some((person) => person.userId === user.id))
                      .map((user) => (
                        <option key={user.id} value={user.id}>{user.label}</option>
                      ))}
                  </Select>
                </Field>
                <Field label="Niveau">
                  <Select value={accessLevel} onChange={(event) => setAccessLevel(event.target.value)} className="w-28">
                    <option value="VIEW">Lecture</option>
                    <option value="EDIT">Ecriture</option>
                  </Select>
                </Field>
                <Button size="sm" variant="secondary" loading={accessSaving} disabled={!accessUser} onClick={() => void grantAccess()}>
                  Accorder
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/* ------------------------------------------------------------------ economy */

interface EconomyAnomaly {
  type: string;
  severity: 'warning' | 'critical';
  steamId: string;
  playerName: string;
  amount: number;
  reason: string | null;
  occurredAt: string;
}

interface EconomyData {
  summary: {
    transactions: number;
    inflow: number;
    outflow: number;
    net: number;
    byKind: Array<{ kind: string; amount: number; count: number }>;
    topPlayers: Array<{ playerName: string; amount: number; count: number }>;
    corrections?: number;
    trackedBalances?: number;
    wealth?: Array<{ key: string; label: string; players: number; total: number }>;
    anomalies?: EconomyAnomaly[];
  };
  transactions: Array<{ id: string; playerName: string; amount: number; kind: string; reason: string | null; serverName: string; occurredAt: string }>;
}

function EconomyView(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('economy.manage');
  const [hours, setHours] = React.useState(24);
  const [kind, setKind] = React.useState('');
  const [correctionOpen, setCorrectionOpen] = React.useState(false);
  const [correction, setCorrection] = React.useState({ steamId: '', playerName: '', amount: '', reason: '' });
  const [saving, setSaving] = React.useState(false);
  const data = useAsync<EconomyData>(
    () => api(`/economy?hours=${hours}&pageSize=80${kind ? `&kind=${encodeURIComponent(kind)}` : ''}`),
    [hours, kind],
  );

  const submitCorrection = async () => {
    setSaving(true);
    try {
      await api('/economy/corrections', {
        method: 'POST',
        body: JSON.stringify({
          steamId: correction.steamId.trim(),
          playerName: correction.playerName.trim() || undefined,
          amount: Number(correction.amount),
          reason: correction.reason.trim(),
        }),
      });
      toast.success('Correction enregistree', 'Ecriture comptable ajoutee au grand livre.');
      setCorrectionOpen(false);
      setCorrection({ steamId: '', playerName: '', amount: '', reason: '' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Correction impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Transactions" value={String(data.data?.summary.transactions ?? '—')} hint={`${hours} h`} />
        <StatCard label="Entrees" value={`$${data.data?.summary.inflow ?? 0}`} tone="success" icon={<ArrowUpRight className="h-3.5 w-3.5" />} />
        <StatCard label="Depenses" value={`$${data.data?.summary.outflow ?? 0}`} tone="danger" icon={<ArrowDownRight className="h-3.5 w-3.5" />} />
        <StatCard label="Flux net" value={`$${data.data?.summary.net ?? 0}`} tone={(data.data?.summary.net ?? 0) >= 0 ? 'success' : 'danger'} />
      </div>
      <Card>
        <CardHeader
          title="Transactions observees"
          subtitle="L’agent compare la monnaie a chaque tick et envoie les variations ; aucun montant n’est fabrique."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={kind} onChange={(event) => setKind(event.target.value)} className="w-36">
                <option value="">Tous types</option>
                {['OBSERVED', 'CORRECTION', 'SALARY', 'PURCHASE', 'TRANSFER'].map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </Select>
              <Select value={String(hours)} onChange={(event) => setHours(Number(event.target.value))} className="w-28">
                <option value="6">6 h</option>
                <option value="24">24 h</option>
                <option value="72">72 h</option>
              </Select>
              {canManage ? (
                <Button size="sm" variant="secondary" onClick={() => setCorrectionOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Correction
                </Button>
              ) : null}
            </div>
          }
        />
        {data.loading && !data.data ? <LoadingBlock /> : (data.data?.transactions ?? []).length === 0 ? (
          <EmptyState icon={<Coins className="h-5 w-5" />} title="Aucune transaction" description="Les changements de monnaie seront remontes par l’agent apres sa prochaine execution." />
        ) : (
          <Table>
            <thead><tr><Th>Joueur</Th><Th>Montant</Th><Th>Type</Th><Th>Motif</Th><Th>Serveur</Th><Th>Date</Th></tr></thead>
            <tbody>
              {(data.data?.transactions ?? []).map((row) => (
                <tr key={row.id}>
                  <Td>{row.playerName}</Td>
                  <Td className={row.amount >= 0 ? 'font-mono text-[12px] text-success' : 'font-mono text-[12px] text-danger'}>{row.amount >= 0 ? '+' : ''}{row.amount}</Td>
                  <Td><Badge tone="muted">{row.kind}</Badge></Td>
                  <Td className="max-w-[320px] truncate text-[11px]">{row.reason ?? '—'}</Td>
                  <Td className="text-[11px]">{row.serverName}</Td>
                  <Td className="whitespace-nowrap text-[10.5px] text-faint">{formatRelative(row.occurredAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Classes de richesse"
            subtitle="Repartition des soldes connus, dernier solde remonte par l’agent."
            action={<Badge tone="muted">{data.data?.summary.trackedBalances ?? 0} solde(s)</Badge>}
          />
          <CardBody className="space-y-2">
            {(data.data?.summary.wealth ?? []).length === 0 ? (
              <p className="text-[12px] text-faint">Aucun solde remonte sur la periode.</p>
            ) : (
              (data.data?.summary.wealth ?? []).map((bucket) => {
                const max = Math.max(...(data.data?.summary.wealth ?? []).map((entry) => entry.players), 1);
                return (
                  <div key={bucket.key}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="text-muted">{bucket.label}</span>
                      <span className="text-faint">{bucket.players} joueur(s) · ${bucket.total}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.max(3, Math.round((bucket.players / max) * 100))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Anomalies detectees"
            subtitle="Transactions importantes, soldes negatifs et rafales."
            action={<Badge tone={(data.data?.summary.anomalies ?? []).length ? 'warning' : 'success'}>{data.data?.summary.anomalies?.length ?? 0}</Badge>}
          />
          <CardBody className="space-y-1.5">
            {(data.data?.summary.anomalies ?? []).length === 0 ? (
              <p className="text-[12px] text-faint">Aucune anomalie sur la periode.</p>
            ) : (
              (data.data?.summary.anomalies ?? []).map((anomaly, index) => (
                <div key={`${anomaly.type}:${anomaly.steamId}:${index}`} className="rounded-lg border border-line bg-base/30 px-2.5 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 text-[11.5px] text-ink">
                      <AlertTriangle className={anomaly.severity === 'critical' ? 'h-3.5 w-3.5 text-danger' : 'h-3.5 w-3.5 text-warning'} />
                      {anomaly.playerName}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Badge tone={anomaly.severity === 'critical' ? 'danger' : 'warning'}>{anomaly.type}</Badge>
                      <span className={anomaly.amount >= 0 ? 'font-mono text-[11px] text-success' : 'font-mono text-[11px] text-danger'}>
                        {anomaly.amount >= 0 ? '+' : ''}{anomaly.amount}
                      </span>
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-faint">
                    {anomaly.reason ?? 'Aucun motif fourni'} · {formatRelative(anomaly.occurredAt)} · <span className="font-mono">{anomaly.steamId}</span>
                  </p>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={correctionOpen}
        onClose={() => setCorrectionOpen(false)}
        title="Correction economique"
        description="Ecriture comptable signee et auditee. Elle ne modifie pas la monnaie en jeu."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCorrectionOpen(false)}>Annuler</Button>
            <Button
              size="sm"
              variant="primary"
              loading={saving}
              disabled={!correction.steamId.trim() || !correction.amount || correction.reason.trim().length < 4}
              onClick={() => void submitCorrection()}
            >
              Enregistrer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="SteamID64" required>
              <Input value={correction.steamId} onChange={(event) => setCorrection({ ...correction, steamId: event.target.value })} placeholder="76561198000000000" />
            </Field>
            <Field label="Nom du joueur" hint="Optionnel si connu du grand livre.">
              <Input value={correction.playerName} onChange={(event) => setCorrection({ ...correction, playerName: event.target.value })} />
            </Field>
          </div>
          <Field label="Montant" required hint="Positif = credit, negatif = debit.">
            <Input type="number" value={correction.amount} onChange={(event) => setCorrection({ ...correction, amount: event.target.value })} placeholder="-5000" />
          </Field>
          <Field label="Motif" required hint="Conserve dans le grand livre et le journal d’audit.">
            <Textarea value={correction.reason} onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} className="min-h-20" placeholder="Remboursement d’un achat double" />
          </Field>
        </div>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------- darkrp */

interface JobRow {
  id: string;
  key: string;
  name: string;
  category: string | null;
  salary: number;
  maxPlayers: number;
  status: string;
  version: number;
  weapons: unknown[];
  commands: unknown[];
}

function DarkrpView(): React.ReactElement {
  const toast = useToast();
  const data = useAsync<{ jobs: JobRow[] }>(() => api('/darkrp/jobs'), []);
  const servers = useAsync<{ servers: Array<{ id: string; name: string; agent?: { online: boolean } }> }>(() => api('/servers'), []);
  const [deployServer, setDeployServer] = React.useState('');
  const [deploying, setDeploying] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  const deploy = async () => {
    if (!deployServer) {
      toast.error('Serveur requis', 'Selectionnez le serveur cible.');
      return;
    }
    setDeploying(true);
    try {
      const response = await api<{ jobs: number; deployment: { version: string } }>('/darkrp/deploy', {
        method: 'POST',
        body: JSON.stringify({ serverId: deployServer }),
      });
      toast.success('Configuration envoyee', `${response.jobs} metier(s) · ${response.deployment.version}`);
    } catch (caught) {
      toast.error('Deploiement impossible', errorMessage(caught));
    } finally {
      setDeploying(false);
    }
  };
  const [form, setForm] = React.useState({ key: '', name: '', category: 'Citoyen', salary: '0', maxPlayers: '0', weapons: '', commands: '' });
  const [saving, setSaving] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api('/darkrp/jobs', {
        method: 'POST',
        body: JSON.stringify({
          key: form.key.trim(),
          name: form.name.trim(),
          category: form.category.trim(),
          salary: Number(form.salary) || 0,
          maxPlayers: Number(form.maxPlayers) || 0,
          weapons: form.weapons.split(',').map((entry) => entry.trim()).filter(Boolean),
          commands: form.commands.split('\n').map((entry) => entry.trim()).filter(Boolean),
        }),
      });
      toast.success('Metier cree en brouillon');
      setOpen(false);
      setForm({ key: '', name: '', category: 'Citoyen', salary: '0', maxPlayers: '0', weapons: '', commands: '' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id: string, status: string) => {
    try {
      await api(`/darkrp/jobs/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) });
      await data.reload(true);
    } catch (caught) {
      toast.error('Statut non modifie', errorMessage(caught));
    }
  };

  return (
    <>
      <InlineNotice tone="warning" title="Deploiement reel via l’agent">
        Les metiers publies sont envoyes a l’agent sous forme de code Lua puis appliques a DarkRP. Le ConVar
        <code className="mx-1 font-mono text-ink">redcore_allow_lua</code> doit valoir <strong>1</strong> sur le serveur cible.
        Le resultat reel remonte dans le module Deploiements.
      </InlineNotice>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <Card>
        <CardHeader
          title="Synchroniser vers Garry’s Mod"
          subtitle="Envoie tous les metiers au statut LIVE du serveur selectionne."
          action={
            <Button size="sm" variant="primary" loading={deploying} disabled={!deployServer} onClick={() => void deploy()}>
              <Rocket className="h-3.5 w-3.5" /> Deployer
            </Button>
          }
        />
        <CardBody>
          <Field label="Serveur cible">
            <Select value={deployServer} onChange={(event) => setDeployServer(event.target.value)} className="w-full sm:w-96">
              <option value="">Selectionner un serveur</option>
              {(servers.data?.servers ?? []).map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name} · {server.agent?.online ? 'agent en ligne' : 'agent hors ligne'}
                </option>
              ))}
            </Select>
          </Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Metiers" subtitle="Brouillons, revue et publication locale." action={<Button size="sm" variant="primary" onClick={() => setOpen(true)}><Plus className="h-3.5 w-3.5" /> Nouveau metier</Button>} />
        {data.loading && !data.data ? <LoadingBlock /> : (data.data?.jobs ?? []).length === 0 ? (
          <EmptyState icon={<Briefcase className="h-5 w-5" />} title="Aucun metier" description="Creez une configuration de metier pour preparer une future synchronisation." />
        ) : (
          <Table>
            <thead><tr><Th>Cle</Th><Th>Nom</Th><Th>Categorie</Th><Th>Salaire</Th><Th>Places</Th><Th>Version</Th><Th>Statut</Th></tr></thead>
            <tbody>
              {(data.data?.jobs ?? []).map((job) => (
                <tr key={job.id}>
                  <Td className="font-mono text-[10.5px]">{job.key}</Td>
                  <Td className="text-[12px]">{job.name}</Td>
                  <Td className="text-[11px]">{job.category ?? '—'}</Td>
                  <Td className="text-[11px]">${job.salary}</Td>
                  <Td className="text-[11px]">{job.maxPlayers || 'illimite'}</Td>
                  <Td className="text-[11px]">v{job.version}</Td>
                  <Td>
                    <Select value={job.status} onChange={(event) => void setStatus(job.id, event.target.value)} className="h-7 w-36 text-[10.5px]">
                      {['DRAFT', 'PENDING_REVIEW', 'LIVE', 'ARCHIVED'].map((status) => <option key={status}>{status}</option>)}
                    </Select>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Nouveau metier" footer={<><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button><Button size="sm" variant="primary" loading={saving} onClick={() => void submit(new Event('submit') as unknown as React.FormEvent)}>Creer</Button></>}>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Cle" required><Input required value={form.key} onChange={(event) => setForm({ ...form, key: event.target.value })} placeholder="citoyen_vip" /></Field><Field label="Nom" required><Input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field></div>
          <div className="grid gap-3 sm:grid-cols-3"><Field label="Categorie"><Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></Field><Field label="Salaire"><Input type="number" value={form.salary} onChange={(event) => setForm({ ...form, salary: event.target.value })} /></Field><Field label="Places max"><Input type="number" value={form.maxPlayers} onChange={(event) => setForm({ ...form, maxPlayers: event.target.value })} /></Field></div>
          <Field label="Armes" hint="Separees par des virgules."><Input value={form.weapons} onChange={(event) => setForm({ ...form, weapons: event.target.value })} /></Field>
          <Field label="Commandes" hint="Une commande par ligne."><Textarea value={form.commands} onChange={(event) => setForm({ ...form, commands: event.target.value })} className="min-h-20" /></Field>
        </form>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------- addons */

interface AddonConflict {
  key: string;
  type: string;
  label: string;
  detail: string;
  entries: Array<{ server: string; version: string | null; workshopId: string | null }>;
}

function AddonsView(): React.ReactElement {
  const toast = useToast();
  const [q, setQ] = React.useState('');
  const [scanServer, setScanServer] = React.useState('');
  const [scanning, setScanning] = React.useState(false);
  const data = useAsync<{
    addons: Array<{ id: string; name: string; version: string | null; workshopId: string | null; enabled: boolean; detectedAt: string; server: { name: string; environment: string } }>;
    conflicts: AddonConflict[];
    stats: { total: number; withWorkshop: number; servers: number; conflicts: number };
  }>(() => api(`/addons${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const servers = useAsync<{ servers: Array<{ id: string; name: string; agent?: { online: boolean } }> }>(() => api('/servers'), []);
  const scan = useAsync<{ scan: { id: string; status: string; output: string | null; error: string | null; createdAt: string } | null }>(
    () => api(`/addons/files?serverId=${encodeURIComponent(scanServer)}`),
    [scanServer],
  );

  React.useEffect(() => {
    if (scan.data?.scan?.status === 'PENDING' || scan.data?.scan?.status === 'DELIVERED') {
      const timer = window.setTimeout(() => void scan.reload(true), 4000);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [scan.data?.scan?.status, scan.reload]);

  const triggerScan = async () => {
    if (!scanServer) return;
    setScanning(true);
    try {
      await api('/addons/scan', { method: 'POST', body: JSON.stringify({ serverId: scanServer }) });
      toast.success('Exploration demandee', 'La liste arrivera au prochain passage de l agent.');
      await scan.reload(true);
    } catch (caught) {
      toast.error('Exploration impossible', errorMessage(caught));
    } finally {
      setScanning(false);
    }
  };

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Addons detectes" value={String(data.data?.stats.total ?? '—')} />
        <StatCard label="Avec Workshop ID" value={String(data.data?.stats.withWorkshop ?? '—')} tone="info" />
        <StatCard label="Serveurs" value={String(data.data?.stats.servers ?? '—')} tone="success" />
        <StatCard label="Conflits" value={String(data.data?.stats.conflicts ?? '—')} tone={data.data?.stats.conflicts ? 'warning' : 'neutral'} />
      </div>

      {(data.data?.conflicts ?? []).length > 0 ? (
        <Card>
          <CardHeader title="Conflits de versions" subtitle="Un meme addon charge dans des versions ou ateliers differents." />
          <CardBody className="space-y-1.5">
            {(data.data?.conflicts ?? []).map((conflict) => (
              <div key={conflict.key} className="rounded-lg border border-warning/30 bg-warning-soft/10 px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                  <span className="text-[12px] text-ink">{conflict.label}</span>
                  <Badge tone="warning">{conflict.type}</Badge>
                </div>
                <p className="mt-0.5 text-[10.5px] text-faint">{conflict.detail}</p>
                <p className="mt-0.5 font-mono text-[9.5px] text-faint">
                  {conflict.entries.map((entry) => `${entry.server}:${entry.version ?? '?'}${entry.workshopId ? `#${entry.workshopId}` : ''}`).join(' · ')}
                </p>
              </div>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Explorateur distant"
          subtitle="Liste le dossier addons du serveur via l’agent, sans acces fichier depuis le navigateur."
          action={
            <Button size="sm" variant="secondary" loading={scanning} disabled={!scanServer || !(servers.data?.servers ?? []).find((server) => server.id === scanServer)?.agent?.online} onClick={() => void triggerScan()}>
              <FolderOpen className="h-3.5 w-3.5" /> Explorer
            </Button>
          }
        />
        <CardBody className="space-y-2">
          <Field label="Serveur">
            <Select value={scanServer} onChange={(event) => setScanServer(event.target.value)} className="w-full sm:w-96">
              <option value="">Selectionner un serveur</option>
              {(servers.data?.servers ?? []).map((server) => (
                <option key={server.id} value={server.id}>{server.name} · {server.agent?.online ? 'agent en ligne' : 'agent hors ligne'}</option>
              ))}
            </Select>
          </Field>
          {scanServer ? (
            scan.loading && !scan.data ? <LoadingBlock /> : scan.data?.scan ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-faint">
                  <Badge tone={scan.data.scan.status === 'DONE' ? 'success' : scan.data.scan.status === 'FAILED' ? 'danger' : 'warning'}>{scan.data.scan.status}</Badge>
                  <span>{formatRelative(scan.data.scan.createdAt)}</span>
                </div>
                <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-void/60 p-3 font-mono text-[10.5px] leading-5 text-muted rc-scroll-thin">
                  {scan.data.scan.error ?? scan.data.scan.output ?? 'Aucune sortie pour le moment.'}
                </pre>
              </div>
            ) : (
              <p className="text-[11.5px] text-faint">Aucune exploration pour ce serveur.</p>
            )
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Inventaire" subtitle="Les agents declarent les addons charges a chaque cycle." action={<Input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Rechercher…" className="h-8 w-56" />} />
        {data.loading && !data.data ? <LoadingBlock /> : (data.data?.addons ?? []).length === 0 ? <EmptyState icon={<Package className="h-5 w-5" />} title="Aucun addon" description="Un agent connecte enverra la liste de ses addons." /> : (
          <Table>
            <thead><tr><Th>Nom</Th><Th>Serveur</Th><Th>Version</Th><Th>Workshop</Th><Th>Detecte</Th></tr></thead>
            <tbody>
              {(data.data?.addons ?? []).map((addon) => (
                <tr key={addon.id}>
                  <Td className="text-[12px]">{addon.name}<span className="ml-2">{addon.enabled ? <Badge tone="success">Charge</Badge> : <Badge tone="muted">Desactive</Badge>}</span></Td>
                  <Td className="text-[11px]">{addon.server.name}</Td>
                  <Td className="text-[11px]">{addon.version ?? '—'}</Td>
                  <Td className="font-mono text-[10.5px]">{addon.workshopId ?? '—'}</Td>
                  <Td className="text-[10.5px] text-faint">{formatRelative(addon.detectedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------- studio */

interface SnippetRow {
  id: string;
  name: string;
  description: string | null;
  content: string;
  version: number;
  size: number;
  lines: number;
  analysis: { ok?: boolean; findings?: Array<{ severity: string; label: string; detail: string }> } | null;
  updatedAt: string;
}

function StudioView(): React.ReactElement {
  const toast = useToast();
  const data = useAsync<{ snippets: SnippetRow[] }>(() => api('/studio/snippets'), []);
  const [selected, setSelected] = React.useState<SnippetRow | null>(null);
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [content, setContent] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [analysis, setAnalysis] = React.useState<SnippetRow['analysis']>(null);

  const choose = (snippet: SnippetRow | null) => {
    setSelected(snippet);
    setName(snippet?.name ?? '');
    setDescription(snippet?.description ?? '');
    setContent(snippet?.content ?? '');
    setAnalysis(snippet?.analysis ?? null);
  };

  const save = async () => {
    if (!name.trim() || !content.trim()) return;
    setSaving(true);
    try {
      const response = selected
        ? await api<{ snippet: SnippetRow }>(`/studio/snippets/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ name: name.trim(), description: description.trim(), content }) })
        : await api<{ snippet: SnippetRow }>('/studio/snippets', { method: 'POST', body: JSON.stringify({ name: name.trim(), description: description.trim(), content }) });
      setSelected(response.snippet);
      setAnalysis(response.snippet.analysis);
      toast.success(selected ? 'Extrait mis a jour' : 'Extrait cree');
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const analyze = async () => {
    if (!content.trim()) return;
    try {
      const response = await api<{ analysis: SnippetRow['analysis'] }>('/studio/analyze', { method: 'POST', body: JSON.stringify({ content }) });
      setAnalysis(response.analysis);
    } catch (caught) {
      toast.error('Analyse impossible', errorMessage(caught));
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm(`Supprimer l’extrait ${selected.name} ?`)) return;
    try {
      await api(`/studio/snippets/${selected.id}`, { method: 'DELETE' });
      choose(null);
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    }
  };

  return (
    <>
      <InlineNotice tone="info" title="Analyse lexicale, pas compilateur">
        Le studio ne execute pas le code. L’analyse detecte des motifs sensibles et des accolades desequilibrees ; elle ne remplace pas une revue humaine.
      </InlineNotice>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
        <Card>
          <CardHeader title="Extraits" action={<Button size="sm" variant="primary" onClick={() => choose(null)}><Plus className="h-3.5 w-3.5" /> Nouveau</Button>} />
          {data.loading && !data.data ? <LoadingBlock /> : (data.data?.snippets ?? []).length === 0 ? <EmptyState title="Aucun extrait" description="Creez un premier extrait Lua." /> : (
            <div className="space-y-1 p-2">
              {(data.data?.snippets ?? []).map((snippet) => (
                <button key={snippet.id} type="button" onClick={() => choose(snippet)} className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${selected?.id === snippet.id ? 'border-accent/50 bg-accent-soft/40' : 'border-transparent hover:bg-raised'}`}>
                  <span className="block truncate text-[12px] text-ink">{snippet.name}</span>
                  <span className="mt-0.5 block text-[10px] text-faint">v{snippet.version} · {snippet.lines} lignes · {formatRelative(snippet.updatedAt)}</span>
                  {snippet.analysis?.findings?.length ? <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-warning"><AlertTriangle className="h-3 w-3" /> {snippet.analysis.findings.length} alerte(s)</span> : null}
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title={selected ? `Editeur · ${selected.name}` : 'Nouvel extrait'} subtitle="Editeur texte simple ; le code n’est jamais execute par la plateforme." action={<div className="flex gap-1.5">{selected ? <Button size="sm" variant="danger" onClick={() => void remove()}><Trash2 className="h-3.5 w-3.5" /></Button> : null}<Button size="sm" variant="secondary" onClick={() => void analyze()}>Analyser</Button><Button size="sm" variant="primary" loading={saving} onClick={() => void save()}>Enregistrer</Button></div>} />
          <CardBody className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Nom"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field><Field label="Description"><Input value={description} onChange={(event) => setDescription(event.target.value)} /></Field></div>
            <Field label="Code Lua"><Textarea value={content} onChange={(event) => setContent(event.target.value)} spellCheck={false} className="min-h-[380px] font-mono text-[12px] leading-5" placeholder="-- Votre code Lua…" /></Field>
            {analysis ? <div className="space-y-1.5 rounded-lg border border-line bg-base/30 p-3"><p className="text-[11.5px] font-medium text-ink">{analysis.findings?.length ? 'Alertes lexicales' : 'Aucune alerte lexicale'}</p>{(analysis.findings ?? []).map((finding, index) => <p key={`${finding.label}:${index}`} className="text-[11px] text-muted"><Badge tone={finding.severity === 'high' ? 'danger' : finding.severity === 'medium' ? 'warning' : 'muted'}>{finding.severity}</Badge> <span className="ml-1">{finding.label} — {finding.detail}</span></p>)}</div> : null}
          </CardBody>
        </Card>
      </div>
    </>
  );
}

/* ----------------------------------------------------------------------- ai */

interface ChatMessage { role: 'user' | 'assistant'; content: string }

function AssistantView(): React.ReactElement {
  const toast = useToast();
  const status = useAsync<{ configured: boolean; enabled: boolean; provider: string | null; model: string | null; message: string | null }>(() => api('/assistant/status'), []);
  const snippets = useAsync<{ snippets: SnippetRow[] }>(() => api('/studio/snippets'), []);
  const [snippetId, setSnippetId] = React.useState('');
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const selectedSnippet = (snippets.data?.snippets ?? []).find((snippet) => snippet.id === snippetId) ?? null;

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    const next = [...messages, { role: 'user' as const, content: text }];
    setMessages(next);
    setInput('');
    setSending(true);
    try {
      const response = await api<{ reply: string }>('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: next.slice(-12),
          ...(selectedSnippet ? { snippetName: selectedSnippet.name, snippetContent: selectedSnippet.content } : {}),
        }),
      });
      setMessages([...next, { role: 'assistant', content: response.reply }]);
    } catch (caught) {
      toast.error('Assistant indisponible', errorMessage(caught));
      setMessages(messages);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
      <Card>
        <CardHeader title="Conversation" subtitle={status.data?.configured ? `${status.data.provider} · ${status.data.model}` : 'Configuration IA requise'} action={<div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setMessages([])}>Nouvelle conversation</Button><Badge tone={status.data?.enabled ? 'success' : 'warning'}>{status.data?.enabled ? 'Disponible' : 'Non active'}</Badge></div>} />
        <CardBody className="space-y-3">
          {!status.data?.configured ? <InlineNotice tone="warning" title="Aucune cle IA">Ajoutez une cle fournisseur dans Parametres &gt; Patch notes. La meme configuration sert a l’assistant, sans exposer la cle au navigateur.</InlineNotice> : !status.data.enabled ? <InlineNotice tone="warning">L’integration IA est desactivee dans les parametres.</InlineNotice> : null}
          <Field label="Contexte autorise" hint="Un extrait du Studio Lua est joint a chaque message. Aucun autre fichier n’est envoye.">
            <Select value={snippetId} onChange={(event) => setSnippetId(event.target.value)}>
              <option value="">Aucun extrait</option>
              {(snippets.data?.snippets ?? []).map((snippet) => <option key={snippet.id} value={snippet.id}>{snippet.name} · v{snippet.version}</option>)}
            </Select>
          </Field>
          <div className="max-h-[52vh] min-h-72 space-y-3 overflow-y-auto rounded-lg border border-line bg-base/20 p-3 rc-scroll-thin">
            {messages.length === 0 ? <EmptyState icon={<Sparkles className="h-5 w-5" />} title="Posez une question technique" description="Exemple : explique pourquoi un hook DarkRP ne se declenche pas, ou propose un job securise." /> : messages.map((message, index) => (
              <div key={index} className={message.role === 'user' ? 'ml-auto max-w-[85%] rounded-lg border border-accent/30 bg-accent-soft/40 p-2.5' : 'max-w-[90%] rounded-lg border border-line bg-surface p-2.5'}>
                <p className="text-[10px] uppercase tracking-wide text-faint">{message.role === 'user' ? 'Vous' : 'Assistant'}</p>
                <p className="mt-1 whitespace-pre-wrap text-[12px] text-muted">{message.content}</p>
              </div>
            ))}
            {sending ? <p className="text-[11px] text-faint">L’assistant reflechit…</p> : null}
          </div>
          <form onSubmit={send} className="flex gap-2"><Input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Votre question…" disabled={!status.data?.enabled || sending} /><Button type="submit" size="sm" variant="primary" loading={sending} disabled={!input.trim()}><Send className="h-3.5 w-3.5" /> Envoyer</Button></form>
        </CardBody>
      </Card>
      <Card><CardHeader title="Limites" /><CardBody className="space-y-2 text-[11.5px] text-faint"><p>L’assistant ne execute pas de code et ne deploie rien.</p><p>Il recoit la conversation et, si vous le selectionnez, un seul extrait du Studio Lua.</p><p>Les reponses peuvent contenir des erreurs : validez toujours en environnement de test.</p></CardBody></Card>
    </div>
  );
}

/* -------------------------------------------------------------- deployments */

interface DeploymentRow {
  id: string;
  version: string;
  environment: string;
  status: string;
  notes: string | null;
  artifactRef: string | null;
  serverName: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface DeploymentRow {
  id: string;
  version: string;
  environment: string;
  status: string;
  notes: string | null;
  artifactRef: string | null;
  commandId: string | null;
  rollbackOfId: string | null;
  error: string | null;
  serverName: string | null;
  canExecute: boolean;
  canRollback: boolean;
  createdAt: string;
  completedAt: string | null;
}

interface DeploymentServer {
  id: string;
  name: string;
  environment: string;
  agent?: { online: boolean };
}

function DeploymentsView(): React.ReactElement {
  const toast = useToast();
  const data = useAsync<{ deployments: DeploymentRow[] }>(() => api('/deployments'), []);
  const servers = useAsync<{ servers: DeploymentServer[] }>(() => api('/servers'), []);
  const snippets = useAsync<{ snippets: SnippetRow[] }>(() => api('/studio/snippets'), []);
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ version: '', environment: 'DEV', serverId: '', snippetId: '', notes: '' });
  const [saving, setSaving] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.serverId || !form.snippetId) {
      toast.error('Champs requis', 'Selectionnez un serveur et un extrait Lua.');
      return;
    }
    setSaving(true);
    try {
      await api('/deployments', {
        method: 'POST',
        body: JSON.stringify({
          version: form.version.trim(),
          environment: form.environment,
          notes: form.notes.trim() || undefined,
          serverId: form.serverId,
          snippetId: form.snippetId,
        }),
      });
      toast.success('Demande creee');
      setOpen(false);
      setForm({ version: '', environment: 'DEV', serverId: '', snippetId: '', notes: '' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const action = async (id: string, kind: 'approve' | 'execute' | 'rollback' | 'cancel') => {
    try {
      await api(`/deployments/${id}/${kind}`, { method: 'POST' });
      toast.success(
        kind === 'approve'
          ? 'Deploiement approuve'
          : kind === 'execute'
            ? 'Commande envoyee a l’agent'
            : kind === 'rollback'
              ? 'Rollback lance vers le dernier deploiement reussi'
              : 'Demande annulee',
      );
      await data.reload(true);
    } catch (caught) {
      toast.error('Action impossible', errorMessage(caught));
    }
  };

  return (
    <>
      <InlineNotice tone="warning" title="Execution reelle via l’agent">
        Un deploiement approuve est envoye a l’agent du serveur puis execute comme code Lua. Le ConVar serveur <code className="font-mono text-ink">redcore_allow_lua</code> doit valoir <strong>1</strong>. Le statut SUCCEEDED ou FAILED provient du retour de l’agent ; aucun resultat n’est simule. Le rollback rejoue le dernier deploiement reussi sur le meme serveur et environnement.
      </InlineNotice>
      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      <Card>
        <CardHeader title="Pipeline" subtitle="Approbation explicite, execution par l’agent et rollback trace." action={<Button size="sm" variant="primary" onClick={() => setOpen(true)}><Plus className="h-3.5 w-3.5" /> Nouvelle demande</Button>} />
        {data.loading && !data.data ? <LoadingBlock /> : (data.data?.deployments ?? []).length === 0 ? <EmptyState icon={<Rocket className="h-5 w-5" />} title="Aucun deploiement" description="Creez une demande depuis un extrait du Studio Lua, puis approuvez-la." /> : (
          <Table>
            <thead><tr><Th>Version</Th><Th>Environnement</Th><Th>Serveur</Th><Th>Statut</Th><Th>Artefact</Th><Th>Creee</Th><Th /></tr></thead>
            <tbody>
              {(data.data?.deployments ?? []).map((row) => (
                <tr key={row.id}>
                  <Td><span className="text-[12px] text-ink">{row.version}</span>{row.notes ? <span className="mt-0.5 block max-w-[280px] truncate text-[10.5px] text-faint">{row.notes}</span> : null}{row.error ? <span className="mt-0.5 block max-w-[280px] truncate text-[10.5px] text-danger" title={row.error}>{row.error}</span> : null}</Td>
                  <Td><Badge tone="info">{row.environment}</Badge></Td>
                  <Td className="text-[11px]">{row.serverName ?? '—'}</Td>
                  <Td><Badge tone={row.status === 'SUCCEEDED' ? 'success' : row.status === 'APPROVED' ? 'info' : row.status === 'DEPLOYING' ? 'warning' : row.status === 'ROLLED_BACK' ? 'muted' : row.status === 'CANCELLED' ? 'muted' : row.status === 'FAILED' ? 'danger' : 'warning'}>{row.status}</Badge></Td>
                  <Td className="max-w-[200px] truncate font-mono text-[10.5px]">{row.artifactRef ?? '—'}</Td>
                  <Td className="text-[10.5px] text-faint">{formatRelative(row.createdAt)}</Td>
                  <Td><div className="flex justify-end gap-1.5">
                    {row.status === 'PENDING' || row.status === 'VALIDATED' ? <Button size="sm" variant="secondary" onClick={() => void action(row.id, 'approve')}><BadgeCheck className="h-3.5 w-3.5" /> Approuver</Button> : null}
                    {row.status === 'APPROVED' && row.canExecute ? <Button size="sm" variant="primary" onClick={() => void action(row.id, 'execute')}><RefreshCw className="h-3.5 w-3.5" /> Executer</Button> : null}
                    {row.status === 'SUCCEEDED' && row.canRollback ? <Button size="sm" variant="secondary" onClick={() => void action(row.id, 'rollback')}><ArrowDownRight className="h-3.5 w-3.5" /> Rollback</Button> : null}
                    {['PENDING', 'VALIDATED', 'APPROVED'].includes(row.status) ? <Button size="sm" variant="ghost" onClick={() => void action(row.id, 'cancel')}><XCircle className="h-3.5 w-3.5" /> Annuler</Button> : null}
                  </div></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle demande de deploiement" footer={<><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button><Button size="sm" variant="primary" loading={saving} onClick={() => void submit(new Event('submit') as unknown as React.FormEvent)}>Creer</Button></>}>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Version" required><Input required value={form.version} onChange={(event) => setForm({ ...form, version: event.target.value })} placeholder="v1.4.2" /></Field>
            <Field label="Environnement"><Select value={form.environment} onChange={(event) => setForm({ ...form, environment: event.target.value })}>{['DEV', 'TEST', 'STAGING', 'PRODUCTION'].map((entry) => <option key={entry}>{entry}</option>)}</Select></Field>
          </div>
          <Field label="Serveur cible" required>
            <Select required value={form.serverId} onChange={(event) => setForm({ ...form, serverId: event.target.value })}>
              <option value="">Selectionner un serveur</option>
              {(servers.data?.servers ?? []).map((server) => <option key={server.id} value={server.id}>{server.name} · {server.agent?.online ? 'agent en ligne' : 'agent hors ligne'}</option>)}
            </Select>
          </Field>
          <Field label="Extrait Lua source" required hint="Le contenu est envoye a l’agent uniquement apres approbation et execution.">
            <Select required value={form.snippetId} onChange={(event) => setForm({ ...form, snippetId: event.target.value })}>
              <option value="">Selectionner un extrait</option>
              {(snippets.data?.snippets ?? []).map((snippet) => <option key={snippet.id} value={snippet.id}>{snippet.name} · v{snippet.version}</option>)}
            </Select>
          </Field>
          {!servers.loading && (servers.data?.servers ?? []).length === 0 ? <InlineNotice tone="warning">Aucun serveur accessible : creez d’abord un serveur et connectez son agent.</InlineNotice> : null}
          {!snippets.loading && (snippets.data?.snippets ?? []).length === 0 ? <InlineNotice tone="warning">Aucun extrait Lua accessible : creez-en un dans le Studio.</InlineNotice> : null}
          <Field label="Notes"><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} className="min-h-20" /></Field>
        </form>
      </Modal>
    </>
  );
}
