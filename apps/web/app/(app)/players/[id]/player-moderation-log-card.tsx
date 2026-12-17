'use client';

import * as React from 'react';
import { Ban, ChevronDown, Eye, FileClock, RefreshCw, Send } from 'lucide-react';
import { MODERATION_LOG_LIMIT } from '@redcore/shared';
import { formatDateTime, formatRelative } from '@/lib/format';
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, cn } from '@/components/ui';
import type { ModerationLogEntry } from './types';

type LogFilter = 'ALL' | ModerationLogEntry['kind'];
type LogBadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

const PAGE_SIZE = 20;

const FILTERS: { key: LogFilter; label: string }[] = [
  { key: 'ALL', label: 'Tous' },
  { key: 'ACTION', label: 'Actions' },
  { key: 'SANCTION', label: 'Sanctions' },
  { key: 'SCREEN', label: 'Écran' },
];

const KIND_META: Record<ModerationLogEntry['kind'], { label: string; icon: React.ReactNode; iconClass: string }> = {
  ACTION: {
    label: 'Action',
    icon: <Send className="h-3.5 w-3.5" />,
    iconClass: 'border-accent/30 bg-accent-soft text-accent-bright',
  },
  SANCTION: {
    label: 'Sanction',
    icon: <Ban className="h-3.5 w-3.5" />,
    iconClass: 'border-danger/30 bg-danger-soft text-danger',
  },
  SCREEN: {
    label: 'Écran',
    icon: <Eye className="h-3.5 w-3.5" />,
    iconClass: 'border-info/30 bg-info-soft text-info',
  },
};

function statusTone(entry: ModerationLogEntry): LogBadgeTone {
  if (entry.kind === 'ACTION') {
    if (entry.status === 'DONE') return 'success';
    if (entry.status === 'FAILED') return 'danger';
    if (entry.status === 'DELIVERED') return 'info';
    if (entry.status === 'EXPIRED') return 'warning';
    return 'muted';
  }
  if (entry.kind === 'SANCTION') {
    if (entry.status === 'ACTIVE') return 'danger';
    if (entry.status === 'EXPIRED') return 'muted';
    return 'neutral';
  }
  if (entry.status === 'WATCH') return 'info';
  if (entry.status === 'EXPIRED') return 'warning';
  return 'muted';
}

function actionResultClass(status: string): string {
  switch (status) {
    case 'DONE':
      return 'border-success/25 bg-success-soft/60 text-success';
    case 'FAILED':
      return 'border-danger/25 bg-danger-soft/60 text-danger';
    case 'DELIVERED':
      return 'border-info/25 bg-info-soft/50 text-info';
    case 'EXPIRED':
      return 'border-warning/25 bg-warning-soft/50 text-warning';
    default:
      return 'border-line bg-raised/60 text-muted';
  }
}

function sanctionOutcome(entry: Extract<ModerationLogEntry, { kind: 'SANCTION' }>): string {
  if (entry.status === 'REVOKED') {
    const who = entry.revokedByLabel || 'un administrateur';
    const when = entry.revokedAt ? ` le ${formatDateTime(entry.revokedAt)}` : '';
    return `Levée par ${who}${when}${entry.revokedReason ? ` — ${entry.revokedReason}` : ''}`;
  }
  if (entry.status === 'EXPIRED') return `Expirée le ${formatDateTime(entry.expiresAt)}`;
  return entry.expiresAt ? `Expire le ${formatDateTime(entry.expiresAt)}` : 'Sanction permanente';
}

function ModerationLogRow({ entry }: { entry: ModerationLogEntry }): React.ReactElement {
  const meta = KIND_META[entry.kind];
  const context =
    entry.kind === 'SANCTION'
      ? entry.scope === 'SERVER'
        ? `Serveur · ${entry.serverName ?? 'inconnu'}`
        : 'Réseau entier'
      : entry.serverName;
  const detail = entry.kind === 'SANCTION' ? `Motif : ${entry.reason}` : entry.detail;

  return (
    <li className="flex gap-3 rounded-lg border border-line bg-base/40 p-3">
      <span
        className={cn(
          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
          meta.iconClass,
        )}
        aria-hidden="true"
      >
        {meta.icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-line bg-raised/60 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-faint">
            {meta.label}
          </span>
          <span className="text-[12.5px] font-medium text-ink">{entry.title}</span>
          <Badge tone={statusTone(entry)}>{entry.statusLabel}</Badge>
          {context ? <span className="text-[10.5px] text-faint">{context}</span> : null}
        </div>

        {detail ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
            {detail}
          </p>
        ) : null}

        {entry.kind === 'ACTION' ? (
          <div
            className={cn(
              'mt-1.5 rounded-md border px-2 py-1.5 text-[11px] leading-relaxed',
              actionResultClass(entry.status),
            )}
          >
            <span className="font-medium">Résultat : </span>
            <span className="whitespace-pre-wrap break-words">{entry.result}</span>
          </div>
        ) : null}

        {entry.kind === 'SANCTION' ? (
          <p className="mt-1.5 break-words text-[11px] leading-relaxed text-faint">{sanctionOutcome(entry)}</p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-faint">
          <span>
            Par <span className="font-medium text-muted">{entry.authorLabel}</span>
          </span>
          <span aria-hidden="true">·</span>
          <time dateTime={entry.at} title={formatRelative(entry.at)}>
            {formatDateTime(entry.at)}
          </time>
          {entry.kind === 'ACTION' && entry.completedAt ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Résultat reçu le {formatDateTime(entry.completedAt)}</span>
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export interface PlayerModerationLogCardProps {
  entries: ModerationLogEntry[];
  onRefresh?: () => void | Promise<void>;
}

export function PlayerModerationLogCard({
  entries,
  onRefresh,
}: PlayerModerationLogCardProps): React.ReactElement {
  const [filter, setFilter] = React.useState<LogFilter>('ALL');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_SIZE);
  const [refreshing, setRefreshing] = React.useState(false);

  React.useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter]);

  const counts = React.useMemo<Record<LogFilter, number>>(
    () => ({
      ALL: entries.length,
      ACTION: entries.filter((entry) => entry.kind === 'ACTION').length,
      SANCTION: entries.filter((entry) => entry.kind === 'SANCTION').length,
      SCREEN: entries.filter((entry) => entry.kind === 'SCREEN').length,
    }),
    [entries],
  );

  const filtered = React.useMemo(
    () => (filter === 'ALL' ? entries : entries.filter((entry) => entry.kind === filter)),
    [entries, filter],
  );
  const visible = filtered.slice(0, visibleCount);

  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <FileClock className="h-4 w-4 text-accent-bright" /> Journal de modération
          </span>
        }
        subtitle="Actions envoyées avec leur résultat, sanctions et observations d’écran."
        action={
          onRefresh ? (
            <Button
              size="sm"
              variant="ghost"
              loading={refreshing}
              onClick={() => void refresh()}
              aria-label="Actualiser le journal de modération"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Actualiser
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer le journal de modération">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
                filter === item.key
                  ? 'border-accent/40 bg-accent-soft text-accent-bright'
                  : 'border-line bg-raised/50 text-muted hover:border-line-strong hover:text-ink',
              )}
            >
              {item.label}
              <span className="font-mono text-[10px] opacity-70">{counts[item.key]}</span>
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileClock className="h-5 w-5" />}
            title={entries.length === 0 ? 'Aucun événement de modération' : 'Aucun événement pour ce filtre'}
            description={
              entries.length === 0
                ? 'Les actions envoyées, sanctions et observations d’écran apparaîtront ici avec leur auteur et leur heure.'
                : 'Choisissez un autre filtre pour consulter le reste du journal.'
            }
            className="py-8"
          />
        ) : (
          <ol className="space-y-2">
            {visible.map((entry) => (
              <ModerationLogRow key={entry.id} entry={entry} />
            ))}
          </ol>
        )}

        {visibleCount < filtered.length ? (
          <div className="flex justify-center">
            <Button size="sm" variant="secondary" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
              <ChevronDown className="h-3.5 w-3.5" /> Afficher plus ({filtered.length - visibleCount} restants)
            </Button>
          </div>
        ) : null}

        <p className="text-[10.5px] leading-relaxed text-faint">
          Les {MODERATION_LOG_LIMIT} événements les plus récents sont affichés. Aucune image d’observation d’écran
          n’est conservée dans ce journal.
        </p>
      </CardBody>
    </Card>
  );
}
