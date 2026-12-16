'use client';

import * as React from 'react';
import { ExternalLink, Gamepad2, Pencil, UserRound } from 'lucide-react';
import type { SteamAccountView } from '@redcore/shared';
import { formatDateTime, formatDuration } from '@/lib/format';
import { Badge, Button } from '@/components/ui';

const STATUS_TONES: Record<SteamAccountView['status'], 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'muted',
};

const PREVIEW_LENGTH = 280;

export function SteamAccountCard({
  account,
  canManage,
  onEdit,
}: {
  account: SteamAccountView;
  canManage: boolean;
  onEdit: () => void;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const notes = account.notes ?? '';
  const isLong = notes.length > PREVIEW_LENGTH;
  const displayed =
    expanded || !isLong ? notes : `${notes.slice(0, PREVIEW_LENGTH).trimEnd()}…`;

  return (
    <article className="flex h-full flex-col gap-2.5 rounded-lg border border-line bg-base/30 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={STATUS_TONES[account.status]} dot>
            {account.statusLabel}
          </Badge>
          {account.linkedPlayer ? (
            <Badge tone="info">
              <UserRound className="h-3 w-3" /> Dossier joueur lié
            </Badge>
          ) : (
            <Badge tone="muted">Sans dossier joueur</Badge>
          )}
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center justify-end gap-1">
            <Button size="sm" variant="ghost" onClick={onEdit}>
              <Pencil className="h-3 w-3" /> Modifier
            </Button>
          </div>
        ) : null}
      </div>

      {account.status !== 'ACTIVE' ? (
        <p className="rounded-md border border-line/70 bg-surface/40 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-faint">
          Espace joueur et envoi de récompense bloqués ; connexion au serveur de jeu non bloquée. Ce blocage de l’espace joueur concerne les joueurs qui ont déjà ouvert leur espace ou qui tentent de s’y connecter ; le refus de récompense s’applique à tout compte non actif.
        </p>
      ) : null}

      <div className="flex items-start justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-1.5 break-words text-[13px] font-medium text-ink">
          <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-accent-bright" />
          {account.displayName}
        </h2>
        <a
          href={account.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-0.5 text-[10.5px] text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          Profil Steam <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <dl className="grid gap-1 rounded-md border border-line/70 bg-surface/40 px-2.5 py-2 text-[10.5px] sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-faint">SteamID64</dt>
          <dd className="truncate font-mono text-[11px] text-muted" title={account.steamId}>
            {account.steamId}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-faint">SteamID32</dt>
          <dd className="truncate font-mono text-[11px] text-muted">{account.steamId32}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-faint">Dernière connexion à l’espace joueur</dt>
          <dd className="truncate text-[11px] text-muted">
            {account.lastLoginAt
              ? formatDateTime(account.lastLoginAt)
              : 'Jamais connecté via Steam OpenID'}
          </dd>
        </div>
      </dl>

      {account.linkedPlayer ? (
        <div className="rounded-md border border-info/25 bg-info/5 px-2.5 py-2 text-[11px] text-muted">
          <a
            href={`/players/${account.linkedPlayer.id}`}
            className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-accent-bright"
          >
            <UserRound className="h-3 w-3" /> {account.linkedPlayer.name}
          </a>
          <p className="mt-1 text-[10.5px] text-faint">
            Temps de jeu suivi : {formatDuration(account.linkedPlayer.totalPlaytimeSec)} · dernière présence :{' '}
            {formatDateTime(account.linkedPlayer.lastSeenAt)}
          </p>
        </div>
      ) : (
        <p className="text-[10.5px] text-faint">
          Aucun dossier joueur alimenté par les agents pour ce SteamID64.
        </p>
      )}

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
        <span>Source : {account.createdByLabel}</span>
        <span>mis à jour le {formatDateTime(account.updatedAt)}</span>
      </div>
    </article>
  );
}
