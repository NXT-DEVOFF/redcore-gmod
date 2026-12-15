'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, ExternalLink, RefreshCw, Scale, X } from 'lucide-react';
import { APPEAL_NOTE_MAX, APPEAL_NOTE_MIN } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Textarea,
} from '@/components/ui';

type AppealStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';
type StatusFilter = 'ALL' | AppealStatus;

interface AppealSanction {
  id: string;
  type: string;
  reason: string;
  active: boolean;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
}

interface AppealItem {
  id: string;
  steamId: string;
  playerName: string | null;
  message: string;
  status: AppealStatus;
  reviewNote: string | null;
  reviewedByLabel: string | null;
  createdAt: string;
  reviewedAt: string | null;
  sanctionLinked: boolean;
  sanction: AppealSanction | null;
}

interface AppealsData {
  appeals: AppealItem[];
  stats: { total: number; pending: number; accepted: number; rejected: number };
  state: StatusFilter;
  page: number;
  pageSize: number;
  total: number;
  pages: number;
}

const STATUS_META: Record<AppealStatus, { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  PENDING: { label: 'En attente', tone: 'warning' },
  ACCEPTED: { label: 'Accepté', tone: 'success' },
  REJECTED: { label: 'Refusé', tone: 'danger' },
};

const SANCTION_LABELS: Record<string, string> = {
  BAN: 'Bannissement définitif',
  TEMPBAN: 'Bannissement temporaire',
  MUTE: 'Mute vocal / chat',
  GAG: 'Gag chat',
  JAIL: 'Jail',
  WARN: 'Avertissement',
  KICK: 'Expulsion',
  BLACKLIST: 'Blacklist réseau',
};

export default function AppealsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('appeals.manage');
  const canRevoke = can('sanctions.manage');
  const [stateFilter, setStateFilter] = React.useState<StatusFilter>('PENDING');
  const [query, setQuery] = React.useState('');
  const [appliedQuery, setAppliedQuery] = React.useState('');
  const [page, setPage] = React.useState(1);
  const data = useAsync<AppealsData>(() => {
    const params = new URLSearchParams({ state: stateFilter, page: String(page), pageSize: '25' });
    if (appliedQuery) params.set('q', appliedQuery);
    return api(`/appeals?${params.toString()}`);
  }, [stateFilter, appliedQuery, page]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedQuery(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const [decision, setDecision] = React.useState<{ appeal: AppealItem; status: 'ACCEPTED' | 'REJECTED' } | null>(null);
  const [note, setNote] = React.useState('');
  const [revokeSanction, setRevokeSanction] = React.useState(false);
  const [deciding, setDeciding] = React.useState(false);

  const appeals = data.data?.appeals ?? [];

  const openDecision = (appeal: AppealItem, status: 'ACCEPTED' | 'REJECTED') => {
    setDecision({ appeal, status });
    setNote('');
    setRevokeSanction(status === 'ACCEPTED' && Boolean(appeal.sanction?.active) && canRevoke);
  };

  const canDecide = note.trim().length >= APPEAL_NOTE_MIN && note.trim().length <= APPEAL_NOTE_MAX;

  const submitDecision = async () => {
    if (!decision || !canDecide) return;
    setDeciding(true);
    try {
      const shouldRevoke =
        decision.status === 'ACCEPTED' &&
        revokeSanction &&
        canRevoke &&
        Boolean(decision.appeal.sanction?.active);
      const result = await api<{ appeal: AppealItem; sanctionRevoked: boolean }>(`/appeals/${decision.appeal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: decision.status,
          note: note.trim(),
          ...(decision.status === 'ACCEPTED' ? { revokeSanction: shouldRevoke } : {}),
        }),
      });
      toast.success(
        decision.status === 'ACCEPTED' ? 'Appel accepté' : 'Appel refusé',
        result.sanctionRevoked ? 'La sanction liée a été levée.' : undefined,
      );
      setDecision(null);
      await data.reload(true);
    } catch (caught) {
      toast.error('Décision impossible', errorMessage(caught));
    } finally {
      setDeciding(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Modération</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Scale className="h-5 w-5 text-accent-bright" /> Appels de sanctions
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Appels déposés depuis le portail public ; chaque décision est tracée dans le journal d’audit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          <Link
            href="/portal#appels"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Portail public
          </Link>
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="En attente" value={String(data.data?.stats.pending ?? '—')} tone="warning" />
        <StatCard label="Acceptés" value={String(data.data?.stats.accepted ?? '—')} tone="success" />
        <StatCard label="Refusés" value={String(data.data?.stats.rejected ?? '—')} tone="danger" />
        <StatCard label="Total" value={String(data.data?.stats.total ?? '—')} hint="Tous états confondus" />
      </div>

      <Card>
        <CardHeader
          title="Appels reçus"
          subtitle="Le joueur dépose son SteamID64 et son message ; la dernière sanction active est liée automatiquement."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Pseudo, SteamID, message…"
                className="w-48"
              />
              <Select
                value={stateFilter}
                onChange={(event) => {
                  setStateFilter(event.target.value as StatusFilter);
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="PENDING">En attente</option>
                <option value="ALL">Tous</option>
                <option value="ACCEPTED">Acceptés</option>
                <option value="REJECTED">Refusés</option>
              </Select>
            </div>
          }
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : appeals.length === 0 ? (
          <EmptyState
            icon={<Scale className="h-5 w-5" />}
            title="Aucun appel"
            description={
              appliedQuery || stateFilter !== 'ALL'
                ? 'Aucun appel ne correspond au filtre sélectionné.'
                : 'Les appels déposés depuis le portail public apparaîtront ici.'
            }
          />
        ) : (
          <>
          <div className="space-y-2 p-3">
            {appeals.map((appeal) => {
              const meta = STATUS_META[appeal.status];
              return (
                <article key={appeal.id} className="rounded-lg border border-line bg-base/30 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[12.5px] font-medium text-ink">
                          {appeal.playerName ?? 'Joueur inconnu'}
                        </p>
                        <span className="font-mono text-[10.5px] text-faint">{appeal.steamId}</span>
                        <Badge tone={meta.tone} dot>
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-muted">{appeal.message}</p>
                      {appeal.sanction ? (
                        <div className="mt-2 rounded-lg border border-line bg-surface/40 px-3 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11.5px] font-medium text-ink">
                              Sanction liée : {SANCTION_LABELS[appeal.sanction.type] ?? appeal.sanction.type}
                            </span>
                            <Badge tone={appeal.sanction.active ? 'warning' : 'muted'}>
                              {appeal.sanction.active ? 'Active' : appeal.sanction.revokedAt ? 'Levée' : 'Expirée'}
                            </Badge>
                          </div>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{appeal.sanction.reason}</p>
                          <p className="mt-1 text-[10.5px] text-faint">
                            Prononcée le {formatDateTime(appeal.sanction.createdAt)}
                            {appeal.sanction.revokedAt ? ` · levée le ${formatDateTime(appeal.sanction.revokedAt)}` : ''}
                          </p>
                        </div>
                      ) : appeal.sanctionLinked ? (
                        <p className="mt-2 rounded-lg border border-line bg-surface/40 px-3 py-2 text-[11px] text-faint">
                          Sanction liée : détails masqués (permission sanctions.view requise).
                        </p>
                      ) : (
                        <p className="mt-2 text-[11px] text-faint">
                          Aucune sanction active liée au moment du dépôt.
                        </p>
                      )}
                      {appeal.reviewNote ? (
                        <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                          <span className="font-medium text-ink">Décision :</span> {appeal.reviewNote}
                          {appeal.reviewedByLabel ? ` — ${appeal.reviewedByLabel}` : ''}
                          {appeal.reviewedAt ? ` · ${formatDateTime(appeal.reviewedAt)}` : ''}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-2 text-right">
                      <p className="text-[10.5px] text-faint">Déposé {formatDateTime(appeal.createdAt)}</p>
                      {appeal.sanction ? (
                        <Link
                          href="/modules/sanctions"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-accent-bright hover:underline"
                        >
                          Sanctions <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : null}
                      {appeal.status === 'PENDING' && canManage ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button size="sm" variant="primary" onClick={() => openDecision(appeal, 'ACCEPTED')}>
                            <Check className="h-3 w-3" /> Accepter
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => openDecision(appeal, 'REJECTED')}>
                            <X className="h-3 w-3" /> Refuser
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {data.data && data.data.pages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 px-4 py-2.5 text-[11.5px] text-faint">
              <span>
                Page {data.data.page} / {data.data.pages} · {data.data.total} appel(s)
              </span>
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                  Précédent
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= data.data.pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          ) : data.data ? (
            <div className="border-t border-line/80 px-4 py-2.5 text-[11.5px] text-faint">
              {data.data.total} appel(s)
            </div>
          ) : null}
          </>
        )}
      </Card>

      <Modal
        open={Boolean(decision)}
        onClose={() => {
          if (!deciding) setDecision(null);
        }}
        title={decision?.status === 'ACCEPTED' ? 'Accepter l’appel' : 'Refuser l’appel'}
        description={
          decision
            ? `${decision.appeal.playerName ?? 'Joueur'} — ${decision.appeal.steamId}`
            : undefined
        }
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setDecision(null)} disabled={deciding}>
              Annuler
            </Button>
            <Button
              size="sm"
              variant={decision?.status === 'ACCEPTED' ? 'primary' : 'danger'}
              loading={deciding}
              disabled={!canDecide}
              onClick={() => void submitDecision()}
            >
              {decision?.status === 'ACCEPTED' ? 'Accepter l’appel' : 'Refuser l’appel'}
            </Button>
          </>
        }
      >
        {decision ? (
          <div className="space-y-3">
            <p className="whitespace-pre-wrap rounded-lg border border-line bg-base/30 p-3 text-[12px] leading-relaxed text-muted">
              {decision.appeal.message}
            </p>
            {decision.status === 'ACCEPTED' && decision.appeal.sanction?.active ? (
              <div className="rounded-lg border border-line bg-base/30 px-3 py-2">
                <label className="flex items-start gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={revokeSanction}
                    disabled={!canRevoke}
                    onChange={(event) => setRevokeSanction(event.target.checked)}
                  />
                  <span>
                    <span className="font-medium text-ink">Lever la sanction liée</span>
                    <span className="block text-[11px] text-faint">
                      La sanction sera marquée levée et les agents resynchronisés.
                    </span>
                  </span>
                </label>
                {!canRevoke ? (
                  <p className="mt-1 text-[11px] text-warning">
                    Permission sanctions.manage requise pour lever la sanction.
                  </p>
                ) : null}
              </div>
            ) : null}
            <Field
              label="Note de décision"
              required
              hint={`Conservée dans l’historique de l’appel et l’audit (${note.trim().length}/${APPEAL_NOTE_MAX} caractères).`}
            >
              <Textarea
                value={note}
                maxLength={APPEAL_NOTE_MAX}
                className="min-h-20"
                placeholder={decision.status === 'ACCEPTED' ? 'Appel accepté : …' : 'Appel refusé : …'}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            {decision.status === 'REJECTED' && decision.appeal.sanction?.active ? (
              <InlineNotice tone="warning">
                La sanction liée reste active ; elle peut être levée séparément depuis le module Sanctions.
              </InlineNotice>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
