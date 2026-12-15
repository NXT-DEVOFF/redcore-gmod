'use client';

import * as React from 'react';
import { Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import type { KnowledgeArticleView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const CATEGORY_TONES: Record<
  KnowledgeArticleView['category'],
  'accent' | 'warning' | 'info' | 'success' | 'muted'
> = {
  PROCEDURE: 'accent',
  RULE: 'info',
  TUTORIAL: 'success',
  FAQ: 'warning',
  OTHER: 'muted',
};

const STATUS_TONES: Record<
  KnowledgeArticleView['status'],
  'success' | 'warning' | 'muted'
> = {
  DRAFT: 'warning',
  PUBLISHED: 'success',
  ARCHIVED: 'muted',
};

const PREVIEW_LENGTH = 320;

export function KnowledgeArticleCard({
  article,
  canManage,
  busy,
  onTogglePin,
  onEdit,
  onDelete,
}: {
  article: KnowledgeArticleView;
  canManage: boolean;
  busy: boolean;
  onTogglePin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const isLong = article.content.length > PREVIEW_LENGTH;
  const displayed =
    expanded || !isLong
      ? article.content
      : `${article.content.slice(0, PREVIEW_LENGTH).trimEnd()}…`;

  return (
    <article className="flex h-full flex-col gap-2 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={CATEGORY_TONES[article.category]}>{article.categoryLabel}</Badge>
          <Badge tone={STATUS_TONES[article.status]}>{article.statusLabel}</Badge>
          {article.pinned ? <Badge tone="warning">Épinglé</Badge> : null}
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button size="sm" variant="ghost" disabled={busy} onClick={onTogglePin}>
              {article.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              {article.pinned ? 'Désépingler' : 'Épingler'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Modifier
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Supprimer
            </Button>
          </div>
        ) : null}
      </div>

      <h2 className="text-[13px] font-medium text-ink">{article.title}</h2>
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

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {article.authorLabel}</span>
        <span>mis à jour le {formatDateTime(article.updatedAt)}</span>
      </div>
    </article>
  );
}
