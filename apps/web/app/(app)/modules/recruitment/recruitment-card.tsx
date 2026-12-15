'use client';

import * as React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { RecruitmentCandidateView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const STATUS_TONES: Record<
  RecruitmentCandidateView['status'],
  'info' | 'warning' | 'accent' | 'success' | 'danger'
> = {
  NEW: 'info',
  REVIEW: 'warning',
  INTERVIEW: 'accent',
  ACCEPTED: 'success',
  REJECTED: 'danger',
};

const PREVIEW_LENGTH = 320;

export function RecruitmentCandidateCard({
  candidate,
  canManage,
  busy,
  onEdit,
  onDelete,
}: {
  candidate: RecruitmentCandidateView;
  canManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const isLong = candidate.motivation.length > PREVIEW_LENGTH;
  const displayed =
    expanded || !isLong
      ? candidate.motivation
      : `${candidate.motivation.slice(0, PREVIEW_LENGTH).trimEnd()}…`;

  return (
    <article className="flex h-full flex-col gap-2 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={STATUS_TONES[candidate.status]}>{candidate.statusLabel}</Badge>
          <span className="text-[10.5px] text-faint">{candidate.position}</span>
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

      <h2 className="text-[13px] font-medium text-ink">{candidate.candidateName}</h2>
      <p className="break-words text-[11px] text-muted">
        <span className="text-faint">Poste :</span> {candidate.position} · <span className="text-faint">Contact :</span>{' '}
        <span className="break-all">{candidate.contact}</span>
      </p>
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

      {candidate.internalNote ? (
        <div className="rounded-md border border-line bg-base/50 p-2">
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-faint">Note interne</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
            {candidate.internalNote}
          </p>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {candidate.createdByLabel}</span>
        <span>mis à jour le {formatDateTime(candidate.updatedAt)}</span>
      </div>
    </article>
  );
}
