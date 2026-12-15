'use client';

import * as React from 'react';
import { Check, Lock, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { PollView } from '@redcore/shared';
import { formatDateTime } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

export function PollCard({
  poll,
  canVote,
  canManage,
  busy,
  onVote,
  onToggleStatus,
  onEdit,
  onDelete,
}: {
  poll: PollView;
  canVote: boolean;
  canManage: boolean;
  busy: boolean;
  onVote: (optionId: string) => void;
  onToggleStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
}): React.ReactElement {
  const interactive = canVote && poll.isOpen && poll.userVoteOptionId === null;
  const hasVoted = poll.userVoteOptionId !== null;

  return (
    <article className="flex h-full flex-col gap-2.5 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={poll.isOpen ? 'success' : 'muted'}>{poll.statusLabel}</Badge>
          {hasVoted ? <Badge tone="accent">Votre vote</Badge> : null}
          <span className="text-[10.5px] text-faint">
            {poll.closesAt
              ? `Clôture : ${formatDateTime(poll.closesAt)}`
              : 'Clôture manuelle'}
          </span>
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Modifier
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onToggleStatus}>
              {poll.isOpen ? (
                <>
                  <Lock className="h-3 w-3" /> Clôturer
                </>
              ) : (
                <>
                  <RotateCcw className="h-3 w-3" /> Rouvrir
                </>
              )}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onDelete}>
              <Trash2 className="h-3 w-3" /> Supprimer
            </Button>
          </div>
        ) : null}
      </div>

      <h2 className="text-[13px] font-medium text-ink">{poll.question}</h2>
      {poll.description ? (
        <p className="whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-muted">
          {poll.description}
        </p>
      ) : null}

      <div className="space-y-1.5">
        {poll.options.map((option) => {
          const chosen = poll.userVoteOptionId === option.id;
          if (interactive) {
            return (
              <button
                key={option.id}
                type="button"
                disabled={busy}
                onClick={() => onVote(option.id)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-line bg-base/40 px-2.5 py-1.5 text-left text-[11.5px] text-ink transition-colors hover:border-accent-bright/60 hover:bg-base/70 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="break-words">{option.label}</span>
                <span className="shrink-0 text-[10.5px] text-faint">Voter</span>
              </button>
            );
          }
          return (
            <div key={option.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="flex min-w-0 items-center gap-1 text-ink">
                  <span className="break-words">{option.label}</span>
                  {chosen ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-accent/15 px-1.5 py-0.5 text-[9.5px] font-medium text-accent-bright">
                      <Check className="h-2.5 w-2.5" /> Votre vote
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[10.5px] text-faint">
                  {option.votes} vote(s) · {option.percent}%
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line/60">
                <div
                  className={`h-full rounded-full ${chosen ? 'bg-accent-bright' : 'bg-accent/70'}`}
                  style={{ width: `${Math.min(100, Math.max(0, option.percent))}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {poll.isOpen && canVote && !hasVoted ? (
        <p className="text-[10.5px] text-faint">
          Choisissez une option : une confirmation est demandée, puis le vote est définitif.
        </p>
      ) : null}
      {!poll.isOpen ? (
        <p className="text-[10.5px] text-faint">Sondage fermé : les résultats restent consultables.</p>
      ) : null}
      {poll.isOpen && !canVote && !hasVoted ? (
        <p className="text-[10.5px] text-faint">
          Lecture des résultats uniquement : la permission polls.vote est requise pour voter.
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10.5px] text-faint">
        <span>par {poll.createdByLabel}</span>
        <span>
          {poll.totalVotes} vote(s) · {formatDateTime(poll.createdAt)}
        </span>
      </div>
    </article>
  );
}
