'use client';

import * as React from 'react';
import Link from 'next/link';
import { Ban, Plus, RefreshCw, Search, ShieldOff, Upload } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { formatDateTime, formatRelative } from '@/lib/format';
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
  Tabs,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

interface Sanction {
  id: string;
  type: string;
  label: string;
  scope: string;
  steamId: string;
  playerName: string | null;
  riskScore: number | null;
  playerId: string | null;
  serverId: string | null;
  serverName: string | null;
  reason: string;
  evidence: string | null;
  createdByLabel: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedByLabel: string | null;
  revokedReason: string | null;
  active: boolean;
  createdAt: string;
}

interface SanctionStats {
  activeBans: number;
  activeMutes: number;
  warns24h: number;
  created24h: number;
  revoked24h: number;
}

const TYPES = [
  ['BAN', 'Bannissement definitif'],
  ['TEMPBAN', 'Bannissement temporaire'],
  ['MUTE', 'Mute vocal / chat'],
  ['GAG', 'Gag chat'],
  ['JAIL', 'Jail'],
  ['WARN', 'Avertissement'],
  ['KICK', 'Expulsion'],
  ['BLACKLIST', 'Blacklist reseau'],
] as const;

const TYPE_TONES: Record<string, 'danger' | 'warning' | 'info' | 'muted'> = {
  BAN: 'danger',
  TEMPBAN: 'danger',
  BLACKLIST: 'danger',
  MUTE: 'warning',
  GAG: 'warning',
  JAIL: 'warning',
  WARN: 'info',
  KICK: 'muted',
};

interface FormState {
  type: string;
  scope: 'SERVER' | 'NETWORK';
  steamId: string;
  reason: string;
  evidence: string;
  expiresInHours: string;
  serverId: string;
  applyImmediately: boolean;
}

const EMPTY_FORM: FormState = {
  type: 'BAN',
  scope: 'NETWORK',
  steamId: '',
  reason: '',
  evidence: '',
  expiresInHours: '',
  serverId: '',
  applyImmediately: true,
};

export default function SanctionsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('sanctions.manage');

  const [state, setState] = React.useState<'active' | 'revoked'>('active');
  const [type, setType] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [page, setPage] = React.useState(1);

  const list = useAsync<{
    total: number;
    page: number;
    pageSize: number;
    sanctions: Sanction[];
    stats: SanctionStats;
  }>(
    () =>
      api(
        `/sanctions?state=${state}&page=${page}&pageSize=25${type ? `&type=${type}` : ''}${
          debounced ? `&q=${encodeURIComponent(debounced)}` : ''
        }`,
      ),
    [state, type, debounced, page],
  );

  const servers = useAsync<{ servers: { id: string; name: string }[] }>(() => api('/servers'), []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [revoke, setRevoke] = React.useState<Sanction | null>(null);
  const [revokeReason, setRevokeReason] = React.useState('');
  const [syncing, setSyncing] = React.useState(false);

  const rows = list.data?.sanctions ?? [];
  const stats = list.data?.stats;
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  const update = <K extends keyof FormState,>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const response = await api<{ agentsSynced: number; kickCommandId: string | null }>('/sanctions', {
        method: 'POST',
        body: JSON.stringify({
          type: form.type,
          scope: form.scope,
          steamId: form.steamId.trim(),
          reason: form.reason.trim(),
          ...(form.evidence.trim() ? { evidence: form.evidence.trim() } : {}),
          ...(form.scope === 'SERVER' ? { serverId: form.serverId } : {}),
          ...(form.expiresInHours ? { expiresInHours: Number.parseInt(form.expiresInHours, 10) } : {}),
          applyImmediately: form.applyImmediately,
        }),
      });
      toast.success(
        'Sanction enregistree',
        `${response.agentsSynced} agent(s) resynchronise(s)${
          response.kickCommandId ? ' · expulsion immediate filee' : ''
        }.`,
      );
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      await list.reload(true);
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const submitRevoke = async () => {
    if (!revoke) return;
    try {
      await api(`/sanctions/${revoke.id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: revokeReason.trim() || undefined }),
      });
      toast.success('Sanction levee');
      setRevoke(null);
      setRevokeReason('');
      await list.reload(true);
    } catch (caught) {
      toast.error('Levee impossible', errorMessage(caught));
    }
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const response = await api<{ agentsSynced: number }>('/sanctions/sync', { method: 'POST' });
      toast.success('Synchronisation terminee', `${response.agentsSynced} agent(s) en ligne.`);
    } catch (caught) {
      toast.error('Synchronisation impossible', errorMessage(caught));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">
            Moderation
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Ban className="h-5 w-5 text-accent-bright" /> Sanctions
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Bans, mutes, jails et avertissements synchronises avec les agents de jeu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void list.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <>
              <Button size="sm" variant="secondary" loading={syncing} onClick={() => void sync()}>
                <Upload className="h-3.5 w-3.5" /> Synchroniser
              </Button>
              <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Nouvelle sanction
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {list.error ? <InlineNotice tone="danger">{list.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bans actifs" value={String(stats?.activeBans ?? '—')} hint="Reseau et serveurs" tone="accent" />
        <StatCard label="Mutes actifs" value={String(stats?.activeMutes ?? '—')} hint="Mute / gag" />
        <StatCard label="Avertissements 24 h" value={String(stats?.warns24h ?? '—')} hint="WARN" />
        <StatCard
          label="Creees sur 24 h"
          value={String(stats?.created24h ?? '—')}
          hint={`${stats?.revoked24h ?? 0} levee(s)`}
        />
      </div>

      <Tabs
        tabs={[
          { key: 'active', label: 'Actives', count: stats ? stats.activeBans + stats.activeMutes : 0 },
          { key: 'revoked', label: 'Historique' },
        ]}
        value={state}
        onChange={(key) => {
          setState(key as 'active' | 'revoked');
          setPage(1);
        }}
      />

      <Card>
        <CardHeader
          title={state === 'active' ? 'Sanctions en vigueur' : 'Sanctions levees'}
          subtitle="Chaque action est horodatee et synchronisee avec les agents connectes."
          action={<Badge tone="muted">{list.data?.total ?? 0}</Badge>}
        />
        <CardBody className="grid gap-2 border-b border-line sm:grid-cols-3">
          <Field label="Type">
            <Select
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les types</option>
              {TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Recherche" className="sm:col-span-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="SteamID, motif, auteur…"
                className="pl-8"
              />
            </div>
          </Field>
        </CardBody>

        {list.loading && !list.data ? (
          <LoadingBlock />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<ShieldOff className="h-5 w-5" />}
            title="Aucune sanction"
            description="Les sanctions creees ici sont poussees vers l'agent, qui les applique a la connexion et rafraichit son cache toutes les 5 minutes."
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Type</Th>
                  <Th>Joueur</Th>
                  <Th>Portee</Th>
                  <Th>Motif</Th>
                  <Th>Expiration</Th>
                  <Th>Par</Th>
                  <Th>Date</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((sanction) => (
                  <tr key={sanction.id} className="transition-colors hover:bg-raised/40">
                    <Td>
                      <Badge tone={TYPE_TONES[sanction.type] ?? 'muted'}>{sanction.label}</Badge>
                    </Td>
                    <Td>
                      <span className="text-[12.5px] text-ink">{sanction.playerName ?? 'Joueur inconnu'}</span>
                      <span className="mt-0.5 block font-mono text-[10px] text-faint">{sanction.steamId}</span>
                      {sanction.riskScore ? (
                        <span className="mt-0.5 block text-[10px] text-danger">Risque {sanction.riskScore}</span>
                      ) : null}
                    </Td>
                    <Td className="text-[11px]">
                      {sanction.scope === 'NETWORK' ? 'Reseau' : sanction.serverName ?? 'Serveur'}
                    </Td>
                    <Td className="max-w-[300px]">
                      <span className="line-clamp-2 text-[11.5px] text-muted">{sanction.reason}</span>
                      {sanction.revokedAt ? (
                        <span className="mt-0.5 block text-[10px] text-warning">
                          Levee par {sanction.revokedByLabel}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-[11px]">
                      {sanction.expiresAt ? formatDateTime(sanction.expiresAt) : 'Permanente'}
                    </Td>
                    <Td className="text-[11px]">{sanction.createdByLabel}</Td>
                    <Td className="whitespace-nowrap text-[11px]">{formatRelative(sanction.createdAt)}</Td>
                    <Td>
                      {canManage && sanction.active ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setRevoke(sanction);
                            setRevokeReason('');
                          }}
                        >
                          Lever
                        </Button>
                      ) : null}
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
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nouvelle sanction"
        description="La sanction est enregistree en base, auditee puis synchronisee aux agents."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={submitting} onClick={() => void submit()}>
              Appliquer
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" required>
              <Select value={form.type} onChange={(event) => update('type', event.target.value)}>
                {TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Portee" required>
              <Select
                value={form.scope}
                onChange={(event) => update('scope', event.target.value as 'SERVER' | 'NETWORK')}
              >
                <option value="NETWORK">Reseau entier</option>
                <option value="SERVER">Un serveur</option>
              </Select>
            </Field>
          </div>

          <Field label="SteamID64" required hint="17 chiffres, visible dans le dossier joueur.">
            <Input
              required
              value={form.steamId}
              onChange={(event) => update('steamId', event.target.value)}
              placeholder="7656119..."
              className="font-mono"
            />
          </Field>

          {form.scope === 'SERVER' ? (
            <Field label="Serveur" required>
              <Select value={form.serverId} onChange={(event) => update('serverId', event.target.value)}>
                <option value="">Selectionner…</option>
                {(servers.data?.servers ?? []).map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Duree (heures)"
              hint={form.type === 'TEMPBAN' ? 'Obligatoire pour un tempban.' : 'Vide = permanente.'}
            >
              <Input
                type="number"
                min={1}
                max={8760}
                value={form.expiresInHours}
                onChange={(event) => update('expiresInHours', event.target.value)}
                placeholder="72"
              />
            </Field>
            <Field label="Application immediate">
              <label className="flex h-8.5 items-center gap-2 rounded-lg border border-line bg-base px-2.5 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={form.applyImmediately}
                  onChange={(event) => update('applyImmediately', event.target.checked)}
                />
                Expulser si le joueur est en ligne
              </label>
            </Field>
          </div>

          <Field label="Motif" required>
            <Textarea
              required
              minLength={3}
              value={form.reason}
              onChange={(event) => update('reason', event.target.value)}
              placeholder="Motif precis, regles enfreintes, contexte…"
              className="min-h-20"
            />
          </Field>

          <Field label="Preuves (facultatif)">
            <Textarea
              value={form.evidence}
              onChange={(event) => update('evidence', event.target.value)}
              placeholder="Liens, identifiants de detection, horodatage…"
              className="min-h-16"
            />
          </Field>

          {formError ? <InlineNotice tone="danger">{formError}</InlineNotice> : null}
        </form>
      </Modal>

      <Modal
        open={Boolean(revoke)}
        onClose={() => setRevoke(null)}
        title="Lever la sanction"
        description={revoke ? `${revoke.label} — ${revoke.steamId}` : undefined}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setRevoke(null)}>
              Annuler
            </Button>
            <Button size="sm" variant="danger" onClick={() => void submitRevoke()}>
              Lever la sanction
            </Button>
          </>
        }
      >
        <Field label="Motif de levee">
          <Textarea
            value={revokeReason}
            onChange={(event) => setRevokeReason(event.target.value)}
            placeholder="Appel accepte, erreur de moderation…"
            className="min-h-16"
          />
        </Field>
      </Modal>
    </div>
  );
}
