'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Activity,
  Ban,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Skull,
  XCircle,
} from 'lucide-react';
import {
  ANTICHEAT_CATEGORY_LABELS,
  ANTICHEAT_RULES,
  ANTICHEAT_SEVERITY_LABELS,
  ANTICHEAT_STATUS_LABELS,
  type AnticheatCategory,
  type AnticheatSeverity,
  type AnticheatDetectionStatus,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeBlock,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Table,
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

interface Detection {
  id: string;
  ruleKey: string;
  ruleLabel: string;
  category: string;
  severity: AnticheatSeverity;
  severityLabel: string;
  score: number;
  status: AnticheatDetectionStatus;
  occurrences: number;
  message: string;
  evidence: unknown;
  steamId: string;
  playerName: string;
  playerId: string | null;
  serverId: string;
  serverName: string;
  reviewedByLabel: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
}

interface Rule {
  key: string;
  label: string;
  description: string | null;
  category: string;
  enabled: boolean;
  weight: number;
  threshold: number;
  action: 'NONE' | 'KICK' | 'FREEZE' | 'SLAY';
  updatedAt: string;
}

interface Overview {
  kpis: {
    open: number;
    criticalOpen: number;
    total24h: number;
    confirmed24h: number;
    dismissed24h: number;
    playersFlagged: number;
    rulesEnabled: number;
    rulesTotal: number;
    lastDetectionAt: string | null;
  };
  severityCounts: Record<AnticheatSeverity, number>;
  topRules: { ruleKey: string; label: string; count: number }[];
  topServers: { serverId: string; serverName: string; count: number }[];
  topPlayers: { id: string; name: string; steamId: string; riskScore: number; lastSeenAt: string }[];
  recent: Detection[];
  rules: Rule[];
}

interface DetectionDetail {
  detection: Detection;
  player: {
    id: string;
    name: string;
    steamId: string;
    riskScore: number;
    totalPlaytimeSec: number;
    online: boolean;
  } | null;
  related: Detection[];
  sanctions: { id: string; type: string; reason: string; createdAt: string; revokedAt: string | null }[];
  server: { id: string; name: string; agentOnline: boolean };
}

interface ConfirmState {
  title: string;
  body: string;
  label: string;
  danger?: boolean;
  run: () => Promise<void>;
}

const SEVERITY_TONE: Record<AnticheatSeverity, 'muted' | 'info' | 'warning' | 'danger'> = {
  LOW: 'muted',
  MEDIUM: 'info',
  HIGH: 'warning',
  CRITICAL: 'danger',
};

const STATUS_TONE: Record<AnticheatDetectionStatus, 'warning' | 'success' | 'muted'> = {
  OPEN: 'warning',
  CONFIRMED: 'success',
  DISMISSED: 'muted',
};

export default function AnticheatPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('anticheat.manage');

  const [tab, setTab] = React.useState<'detections' | 'rules'>('detections');
  const [status, setStatus] = React.useState<'ALL' | AnticheatDetectionStatus>('OPEN');
  const [severity, setSeverity] = React.useState<'ALL' | AnticheatSeverity>('ALL');
  const [ruleKey, setRuleKey] = React.useState('ALL');
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [page, setPage] = React.useState(1);

  const overview = useAsync<Overview>(() => api<Overview>('/anticheat'), []);
  const list = useAsync<{
    total: number;
    page: number;
    pageSize: number;
    detections: Detection[];
  }>(
    () =>
      api(
        `/anticheat/detections?page=${page}&pageSize=25${
          status === 'ALL' ? '' : `&status=${status}`
        }${severity === 'ALL' ? '' : `&severity=${severity}`}${
          ruleKey === 'ALL' ? '' : `&ruleKey=${encodeURIComponent(ruleKey)}`
        }${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`,
      ),
    [page, status, severity, ruleKey, debounced],
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const [detail, setDetail] = React.useState<DetectionDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [reviewNote, setReviewNote] = React.useState('');
  const [confirm, setConfirm] = React.useState<ConfirmState | null>(null);
  const [confirmLoading, setConfirmLoading] = React.useState(false);

  const openDetail = React.useCallback(async (id: string) => {
    setDetailLoading(true);
    setReviewNote('');
    try {
      setDetail(await api<DetectionDetail>(`/anticheat/detections/${id}`));
    } catch (caught) {
      toast.error('Detection indisponible', errorMessage(caught));
    } finally {
      setDetailLoading(false);
    }
  }, [toast]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('detection');
    if (requested) void openDetail(requested);
  }, [openDetail]);

  useRealtime({
    onAnticheat: (payload) => {
      toast.push({
        title: 'Detection anticheat',
        description: `${payload.ruleLabel} — ${payload.playerName}`,
        tone: payload.severity === 'CRITICAL' ? 'error' : 'warning',
      });
      void overview.reload(true);
      void list.reload(true);
    },
  });

  const refreshAll = () => {
    void overview.reload(true);
    void list.reload(true);
  };

  const triage = async (next: 'CONFIRMED' | 'DISMISSED') => {
    if (!detail) return;
    try {
      await api(`/anticheat/detections/${detail.detection.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next, note: reviewNote.trim() || undefined }),
      });
      toast.success(next === 'CONFIRMED' ? 'Detection confirmee' : 'Detection ecartee');
      setDetail(null);
      refreshAll();
    } catch (caught) {
      toast.error('Validation impossible', errorMessage(caught));
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmLoading(true);
    try {
      await confirm.run();
      setConfirm(null);
    } catch (caught) {
      toast.error('Action refusee', errorMessage(caught));
    } finally {
      setConfirmLoading(false);
    }
  };

  const dispatch = (action: 'KICK' | 'FREEZE' | 'SLAY') => {
    if (!detail) return;
    const labels = { KICK: 'Expulser', FREEZE: 'Figer', SLAY: 'Slay' };
    setConfirm({
      title: `${labels[action]} ${detail.detection.playerName}`,
      body: `La commande sera delivree a l'agent de ${detail.server.name}. Le resultat est journalise dans l'audit.`,
      label: labels[action],
      danger: action !== 'FREEZE',
      run: async () => {
        await api(`/anticheat/detections/${detail.detection.id}/action`, {
          method: 'POST',
          body: JSON.stringify({
            action,
            reason: `Anticheat — ${detail.detection.ruleLabel}`,
          }),
        });
        toast.success('Commande envoyee a l’agent');
        setDetail(null);
        refreshAll();
      },
    });
  };

  const kpis = overview.data?.kpis;
  const detections = list.data?.detections ?? [];
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const rules = overview.data?.rules ?? [];

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">
            Moderation
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <ShieldAlert className="h-5 w-5 text-accent-bright" /> Anticheat
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Detections expliquees, score de risque et validation humaine. Aucune sanction automatique
            sans configuration explicite.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={refreshAll} loading={overview.loading || list.loading}>
          <RefreshCw className="h-3.5 w-3.5" /> Actualiser
        </Button>
      </div>

      {overview.error ? <InlineNotice tone="danger">{overview.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Detections a verifier"
          value={String(kpis?.open ?? '—')}
          hint={`${kpis?.criticalOpen ?? 0} critique(s)`}
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          tone={kpis && kpis.open > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="24 dernieres heures"
          value={String(kpis?.total24h ?? '—')}
          hint={`${kpis?.confirmed24h ?? 0} confirmee(s) · ${kpis?.dismissed24h ?? 0} ecartee(s)`}
          icon={<Activity className="h-3.5 w-3.5" />}
        />
        <StatCard
          label="Joueurs a risque"
          value={String(kpis?.playersFlagged ?? '—')}
          hint="Score de risque superieur a zero"
          icon={<Ban className="h-3.5 w-3.5" />}
          tone="accent"
        />
        <StatCard
          label="Regles actives"
          value={`${kpis?.rulesEnabled ?? '—'}/${kpis?.rulesTotal ?? '—'}`}
          hint={
            kpis?.lastDetectionAt
              ? `Derniere : ${formatRelative(kpis.lastDetectionAt)}`
              : 'Aucune detection recue'
          }
          icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
        />
      </div>

      <Tabs
        tabs={[
          { key: 'detections', label: 'Detections', count: kpis?.open ?? 0 },
          { key: 'rules', label: 'Regles', count: rules.length },
        ]}
        value={tab}
        onChange={(key) => setTab(key as 'detections' | 'rules')}
      />

      {tab === 'detections' ? (
        <>
          <Card>
            <CardHeader
              title="File de triage"
              subtitle="Chaque ligne provient d'une detection reelle transmise par un agent."
              action={<Badge tone="muted">{list.data?.total ?? 0} resultat(s)</Badge>}
            />
            <CardBody className="grid gap-2 border-b border-line sm:grid-cols-2 xl:grid-cols-5">
              <Field label="Statut">
                <Select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as 'ALL' | AnticheatDetectionStatus);
                    setPage(1);
                  }}
                >
                  <option value="ALL">Tous</option>
                  <option value="OPEN">A verifier</option>
                  <option value="CONFIRMED">Confirmees</option>
                  <option value="DISMISSED">Ecartees</option>
                </Select>
              </Field>
              <Field label="Gravite">
                <Select
                  value={severity}
                  onChange={(event) => {
                    setSeverity(event.target.value as 'ALL' | AnticheatSeverity);
                    setPage(1);
                  }}
                >
                  <option value="ALL">Toutes</option>
                  {Object.entries(ANTICHEAT_SEVERITY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Regle">
                <Select
                  value={ruleKey}
                  onChange={(event) => {
                    setRuleKey(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">Toutes les regles</option>
                  {ANTICHEAT_RULES.map((rule) => (
                    <option key={rule.key} value={rule.key}>
                      {rule.label}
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
                    placeholder="Pseudo, SteamID, message…"
                    className="pl-8"
                  />
                </div>
              </Field>
            </CardBody>

            {list.loading && !list.data ? (
              <LoadingBlock />
            ) : detections.length === 0 ? (
              <EmptyState
                icon={<ShieldCheck className="h-5 w-5" />}
                title="Aucune detection"
                description="Le moteur Lua transmet ses alertes des qu'un serveur est connecte et que redcore_anticheat est actif."
              />
            ) : (
              <>
                <Table>
                  <thead>
                    <tr>
                      <Th>Gravite</Th>
                      <Th>Joueur</Th>
                      <Th>Regle</Th>
                      <Th>Constat</Th>
                      <Th>Occurrences</Th>
                      <Th>Serveur</Th>
                      <Th>Quand</Th>
                      <Th>Statut</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody>
                    {detections.map((detection) => (
                      <tr
                        key={detection.id}
                        className="cursor-pointer transition-colors hover:bg-raised/40"
                        onClick={() => void openDetail(detection.id)}
                      >
                        <Td>
                          <Badge tone={SEVERITY_TONE[detection.severity]}>
                            {detection.severityLabel}
                          </Badge>
                        </Td>
                        <Td>
                          <span className="text-[12.5px] text-ink">{detection.playerName}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-faint">
                            {detection.steamId}
                          </span>
                        </Td>
                        <Td>
                          <span className="text-[12px]">{detection.ruleLabel}</span>
                          <span className="mt-0.5 block text-[10px] text-faint">
                            {ANTICHEAT_CATEGORY_LABELS[detection.category as AnticheatCategory] ??
                              detection.category}
                          </span>
                        </Td>
                        <Td className="max-w-[320px]">
                          <span className="line-clamp-2 text-[11.5px] text-muted">{detection.message}</span>
                        </Td>
                        <Td>{detection.occurrences}</Td>
                        <Td className="text-[11px]">{detection.serverName}</Td>
                        <Td className="whitespace-nowrap text-[11px]">{formatRelative(detection.createdAt)}</Td>
                        <Td>
                          <Badge tone={STATUS_TONE[detection.status]}>
                            {ANTICHEAT_STATUS_LABELS[detection.status]}
                          </Badge>
                        </Td>
                        <Td>
                          <ChevronRight className="h-4 w-4 text-faint" />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <p className="text-[11px] text-faint">
                    Page {list.data?.page ?? 1} sur {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={page <= 1}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      Precedent
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={page >= totalPages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Suivant
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="Joueurs les plus risques" subtitle="Score cumule des detections confirmees" />
              <CardBody className="space-y-2">
                {(overview.data?.topPlayers ?? []).length === 0 ? (
                  <p className="text-[11.5px] text-faint">Aucun joueur avec un score de risque.</p>
                ) : (
                  overview.data?.topPlayers.map((player) => (
                    <div key={player.id} className="flex items-center justify-between gap-3">
                      <Link
                        href={`/players/${player.id}`}
                        className="min-w-0 text-[12px] text-ink hover:text-white"
                      >
                        <span className="block truncate">{player.name}</span>
                        <span className="block font-mono text-[10px] text-faint">{player.steamId}</span>
                      </Link>
                      <span className="shrink-0 font-mono text-[12px] text-danger">{player.riskScore}</span>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Regles les plus declenchees (24 h)" subtitle="Tendances reelles" />
              <CardBody className="space-y-2">
                {(overview.data?.topRules ?? []).length === 0 ? (
                  <p className="text-[11.5px] text-faint">Aucune detection sur 24 heures.</p>
                ) : (
                  overview.data?.topRules.map((rule) => (
                    <div key={rule.ruleKey} className="flex items-center justify-between gap-3 text-[12px]">
                      <span className="truncate text-muted">{rule.label}</span>
                      <span className="font-mono text-[11px] text-faint">{rule.count}</span>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader
            title="Regles anticheat"
            subtitle="Poids = points de risque. Seuil = occurrences avant action automatique. Les actions sont desactivees par defaut."
            action={<Badge tone="muted">{rules.filter((rule) => rule.enabled).length} active(s)</Badge>}
          />
          {overview.loading && !overview.data ? (
            <LoadingBlock />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Regle</Th>
                  <Th>Categorie</Th>
                  <Th>Etat</Th>
                  <Th>Poids</Th>
                  <Th>Seuil</Th>
                  <Th>Action auto</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <RuleRow
                    key={rule.key}
                    rule={rule}
                    canManage={canManage}
                    onSaved={() => void overview.reload(true)}
                  />
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title={detail ? detail.detection.ruleLabel : 'Chargement…'}
        description={
          detail
            ? `${detail.detection.playerName} · ${detail.detection.serverName} · ${formatDateTime(
                detail.detection.createdAt,
              )}`
            : undefined
        }
        wide
        footer={
          detail && canManage ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => void triage('DISMISSED')}>
                <XCircle className="h-3.5 w-3.5" /> Ecarter
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void triage('CONFIRMED')}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Confirmer
              </Button>
              <Button size="sm" variant="secondary" onClick={() => dispatch('FREEZE')}>
                <Snowflake className="h-3.5 w-3.5" /> Figer
              </Button>
              <Button size="sm" variant="danger" onClick={() => dispatch('SLAY')}>
                <Skull className="h-3.5 w-3.5" /> Slay
              </Button>
              <Button size="sm" variant="danger" onClick={() => dispatch('KICK')}>
                <Ban className="h-3.5 w-3.5" /> Kick
              </Button>
            </>
          ) : null
        }
      >
        {detailLoading && !detail ? (
          <LoadingBlock />
        ) : detail ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <Info label="Gravite" value={detail.detection.severityLabel} />
              <Info label="Score" value={String(detail.detection.score)} />
              <Info label="Occurrences" value={String(detail.detection.occurrences)} />
              <Info label="Statut" value={ANTICHEAT_STATUS_LABELS[detail.detection.status]} />
              <Info label="Agent" value={detail.server.agentOnline ? 'En ligne' : 'Hors ligne'} />
              <Info label="Risque joueur" value={detail.player ? String(detail.player.riskScore) : '—'} />
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Constat</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{detail.detection.message}</p>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Preuves</p>
              <div className="mt-1">
                <CodeBlock>{JSON.stringify(detail.detection.evidence ?? {}, null, 2)}</CodeBlock>
              </div>
            </div>

            {detail.detection.reviewNote ? (
              <InlineNotice tone="info" title="Note de revue">
                {detail.detection.reviewNote}
              </InlineNotice>
            ) : null}

            {canManage ? (
              <Field label="Note de revue (facultative)">
                <Textarea
                  value={reviewNote}
                  onChange={(event) => setReviewNote(event.target.value)}
                  placeholder="Element qui justifie la confirmation ou l’ecartement…"
                  className="min-h-16"
                />
              </Field>
            ) : null}

            {detail.related.length > 0 ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
                  Historique du joueur
                </p>
                <ul className="mt-1 divide-y divide-line/60">
                  {detail.related.slice(0, 6).map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="truncate text-[11.5px] text-muted">{entry.ruleLabel}</span>
                      <span className="shrink-0 text-[10px] text-faint">{formatRelative(entry.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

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
        <InlineNotice tone="warning">Cette action est journalisee et delivree a l’agent du serveur.</InlineNotice>
      </Modal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="rounded-lg border border-line bg-base/50 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
      <p className="mt-0.5 text-[12px] text-ink">{value}</p>
    </div>
  );
}

function RuleRow({
  rule,
  canManage,
  onSaved,
}: {
  rule: Rule;
  canManage: boolean;
  onSaved: () => void;
}): React.ReactElement {
  const toast = useToast();
  const [enabled, setEnabled] = React.useState(rule.enabled);
  const [weight, setWeight] = React.useState(String(rule.weight));
  const [threshold, setThreshold] = React.useState(String(rule.threshold));
  const [action, setAction] = React.useState(rule.action);
  const [saving, setSaving] = React.useState(false);

  const dirty =
    enabled !== rule.enabled ||
    weight !== String(rule.weight) ||
    threshold !== String(rule.threshold) ||
    action !== rule.action;

  const save = async () => {
    setSaving(true);
    try {
      await api(`/anticheat/rules/${encodeURIComponent(rule.key)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          enabled,
          weight: Number.parseInt(weight, 10),
          threshold: Number.parseInt(threshold, 10),
          action,
        }),
      });
      toast.success('Regle mise a jour', rule.label);
      onSaved();
    } catch (caught) {
      toast.error('Modification impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr>
      <Td>
        <span className="text-[12.5px] text-ink">{rule.label}</span>
        <span className="mt-0.5 block max-w-[420px] text-[10.5px] text-faint">{rule.description}</span>
        <span className="mt-0.5 block font-mono text-[9.5px] text-faint/80">{rule.key}</span>
      </Td>
      <Td>
        <Badge tone="muted">
          {ANTICHEAT_CATEGORY_LABELS[rule.category as AnticheatCategory] ?? rule.category}
        </Badge>
      </Td>
      <Td>
        <button
          type="button"
          disabled={!canManage}
          onClick={() => setEnabled((value) => !value)}
          className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
            enabled ? 'bg-success/15 text-success' : 'bg-line/70 text-faint'
          } ${canManage ? 'cursor-pointer' : 'cursor-default'}`}
        >
          {enabled ? 'Active' : 'Desactivee'}
        </button>
      </Td>
      <Td>
        <Input
          type="number"
          min={0}
          max={100}
          value={weight}
          disabled={!canManage}
          onChange={(event) => setWeight(event.target.value)}
          className="h-7 w-16 px-1.5 text-center"
        />
      </Td>
      <Td>
        <Input
          type="number"
          min={1}
          max={50}
          value={threshold}
          disabled={!canManage}
          onChange={(event) => setThreshold(event.target.value)}
          className="h-7 w-16 px-1.5 text-center"
        />
      </Td>
      <Td>
        <Select
          value={action}
          disabled={!canManage}
          onChange={(event) => setAction(event.target.value as Rule['action'])}
          className="h-7 w-28 px-1.5 text-[11px]"
        >
          <option value="NONE">Aucune</option>
          <option value="FREEZE">Freeze</option>
          <option value="KICK">Kick</option>
          <option value="SLAY">Slay</option>
        </Select>
      </Td>
      <Td>
        <Button
          size="sm"
          variant="secondary"
          disabled={!canManage || !dirty}
          loading={saving}
          onClick={() => void save()}
        >
          Enregistrer
        </Button>
      </Td>
    </tr>
  );
}
