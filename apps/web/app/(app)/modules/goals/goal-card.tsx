'use client';

import * as React from 'react';
import { CalendarDays, Pencil, Trash2, UserRound } from 'lucide-react';
import { goalIsOverdue, type TeamGoalView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const STATUS_TONES: Record<
  TeamGoalView['status'],
  'info' | 'success' | 'muted'
> = {
  ACTIVE: 'info',
  DONE: 'success',
  CANCELLED: 'muted',
};

const PROGRESS_BARS: Record<TeamGoalView['status'], string> = {
  ACTIVE: 'bg-accent',
  DONE: 'bg-success',
  CANCELLED: 'bg-muted',
};

const PREVIEW_LENGTH = 320;

export function formatGoalDueDate(value: string): string {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function GoalCard({
  goal,
  canManage,
  busy,
  onEdit,
  onDelete,
}: {
  goal: TeamGoalView;
  canManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const description = goal.description ?? '';
  const isLong = description.length > PREVIEW_LENGTH;
  const displayed =
    expanded || !isLong
      ? description
      : `${description.slice(0, PREVIEW_LENGTH).trimEnd()}…`;
  const overdue = goalIsOverdue(goal.status, goal.dueDate);
  const progressWidth = Math.max(0, Math.min(100, goal.progress));

  return (
    <article className="flex h-full flex-col gap-2.5 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={STATUS_TONES[goal.status]}>{goal.statusLabel}</Badge>
          {overdue ? <Badge tone="danger">Échéance dépassée</Badge> : null}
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

      <h2 className="text-[13px] font-medium text-ink">{goal.title}</h2>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-faint">
        <span className="inline-flex items-center gap-1 text-muted">
          <UserRound className="h-3 w-3" /> {goal.owner}
        </span>
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="h-3 w-3" />
          {goal.dueDate ? `Échéance : ${formatGoalDueDate(goal.dueDate)}` : 'Sans échéance'}
        </span>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10.5px] text-faint">
          <span>Progression</span>
          <span className="font-medium text-muted">{goal.progress} %</span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-base/70"
          role="progressbar"
          aria-label={`Progression de l’objectif ${goal.title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={goal.progress}
        >
          <div
            className={`h-full rounded-full ${PROGRESS_BARS[goal.status]}`}
            style={{ width: `${progressWidth}%` }}
          />
        </div>
      </div>

      {description ? (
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
        <span>par {goal.createdByLabel}</span>
        <span>mis à jour le {formatDateTime(goal.updatedAt)}</span>
      </div>
    </article>
  );
}
