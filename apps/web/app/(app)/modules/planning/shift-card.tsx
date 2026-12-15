'use client';

import * as React from 'react';
import { CalendarDays, Pencil, Trash2, UserRound } from 'lucide-react';
import type { StaffShiftView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const STATUS_TONES: Record<
  StaffShiftView['status'],
  'info' | 'success' | 'muted'
> = {
  UPCOMING: 'info',
  ONGOING: 'success',
  PAST: 'muted',
};

const PREVIEW_LENGTH = 320;

export function StaffShiftCard({
  shift,
  canManage,
  busy,
  onEdit,
  onDelete,
}: {
  shift: StaffShiftView;
  canManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const notes = shift.notes ?? '';
  const isLong = notes.length > PREVIEW_LENGTH;
  const displayed =
    expanded || !isLong ? notes : `${notes.slice(0, PREVIEW_LENGTH).trimEnd()}…`;

  return (
    <article className="flex h-full flex-col gap-2 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Badge tone={STATUS_TONES[shift.status]}>{shift.statusLabel}</Badge>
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

      <h2 className="text-[13px] font-medium text-ink">{shift.title}</h2>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-faint">
        <span className="inline-flex items-center gap-1 text-muted">
          <UserRound className="h-3 w-3" /> {shift.assignee}
        </span>
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="h-3 w-3" />
          {formatDateTime(shift.startsAt)} → {formatDateTime(shift.endsAt)}
        </span>
      </div>

      {notes ? (
        <>
          <p className="whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
            {displayed}
          </p>
          {isLong ? (
            <div>
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? 'Réduire' : 'Lire la suite'}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {shift.createdByLabel}</span>
        <span>créé le {formatDateTime(shift.createdAt)}</span>
      </div>
    </article>
  );
}
