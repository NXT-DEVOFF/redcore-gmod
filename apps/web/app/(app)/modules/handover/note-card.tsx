'use client';

import * as React from 'react';
import { Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import type { HandoverNoteView } from '@redcore/shared';
import { formatDateTime, formatRelative } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const CATEGORY_TONES: Record<
  HandoverNoteView['category'],
  'accent' | 'warning' | 'info' | 'success'
> = {
  HANDOVER: 'accent',
  INCIDENT: 'warning',
  INFO: 'info',
  DECISION: 'success',
};

export function HandoverNoteCard({
  note,
  canManage,
  busy,
  onTogglePin,
  onEdit,
  onDelete,
}: {
  note: HandoverNoteView;
  canManage: boolean;
  busy: boolean;
  onTogglePin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  return (
    <article className="flex h-full flex-col gap-2 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={CATEGORY_TONES[note.category]}>{note.categoryLabel}</Badge>
          {note.pinned ? <Badge tone="warning">Épinglée</Badge> : null}
          <span className="text-[10.5px] text-faint">{note.serverName ?? 'Réseau'}</span>
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button size="sm" variant="ghost" disabled={busy} onClick={onTogglePin}>
              {note.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              {note.pinned ? 'Désépingler' : 'Épingler'}
            </Button>
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Modifier
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Supprimer
            </Button>
          </div>
        ) : null}
      </div>

      <h2 className="text-[13px] font-medium text-ink">{note.title}</h2>
      <p className="whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
        {note.content}
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {note.authorLabel}</span>
        <span>
          {formatDateTime(note.createdAt)}
          {note.editedAt ? ` · modifiée ${formatRelative(note.editedAt)}` : ''}
        </span>
      </div>
    </article>
  );
}
