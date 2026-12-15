'use client';

import * as React from 'react';
import { CalendarDays, MapPin, Pencil, Server, Trash2, Users } from 'lucide-react';
import type { RpEventView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const STATUS_TONES: Record<
  RpEventView['status'],
  'info' | 'success' | 'muted' | 'danger'
> = {
  PLANNED: 'info',
  ONGOING: 'success',
  COMPLETED: 'muted',
  CANCELLED: 'danger',
};

export function EventCard({
  event,
  canManage,
  busy,
  onEdit,
  onDelete,
}: {
  event: RpEventView;
  canManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  return (
    <article className="flex h-full flex-col gap-2 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent">{event.categoryLabel}</Badge>
          <Badge tone={STATUS_TONES[event.status]}>{event.statusLabel}</Badge>
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Modifier
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Supprimer
            </Button>
          </div>
        ) : null}
      </div>

      <h2 className="text-[13px] font-medium text-ink">{event.title}</h2>
      <p className="whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
        {event.description}
      </p>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-faint">
        <span className="inline-flex items-center gap-1 text-muted">
          <CalendarDays className="h-3 w-3" />
          {formatDateTime(event.startsAt)} → {formatDateTime(event.endsAt)}
        </span>
        {event.location ? (
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" /> {event.location}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1">
          <Server className="h-3 w-3" /> {event.serverName ?? 'Réseau'}
        </span>
        {event.capacity !== null ? (
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" /> {event.capacity} place(s)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" /> Capacité illimitée
          </span>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {event.createdByLabel}</span>
        <span>créé le {formatDateTime(event.createdAt)}</span>
      </div>
    </article>
  );
}
