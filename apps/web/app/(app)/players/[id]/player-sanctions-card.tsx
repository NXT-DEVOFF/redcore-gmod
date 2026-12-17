'use client';

import * as React from 'react';
import { Ban } from 'lucide-react';
import { playerSanctionTypeLabel } from '@redcore/shared';
import { formatDateTime, formatRelative } from '@/lib/format';
import { Badge, Card, CardBody, CardHeader } from '@/components/ui';
import type { PlayerDetail } from './types';

export interface PlayerSanctionsCardProps {
  sanctions: PlayerDetail['sanctions'];
}

type SanctionStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

const STATUS_META: Record<SanctionStatus, { label: string; tone: 'danger' | 'muted' }> = {
  ACTIVE: { label: 'Active', tone: 'danger' },
  EXPIRED: { label: 'Expirée', tone: 'muted' },
  REVOKED: { label: 'Levée', tone: 'muted' },
};

function sanctionStatus(
  sanction: PlayerDetail['sanctions'][number],
  now: number,
): SanctionStatus {
  if (sanction.revokedAt) return 'REVOKED';
  if (sanction.expiresAt && Date.parse(sanction.expiresAt) <= now) return 'EXPIRED';
  return 'ACTIVE';
}

export function PlayerSanctionsCard({ sanctions }: PlayerSanctionsCardProps): React.ReactElement {
  const now = Date.now();
  return (
    <Card>
      <CardHeader title="Sanctions" subtitle="Historique des sanctions synchronisees par l'agent" />
      <CardBody>
        {sanctions.length === 0 ? (
          <p className="text-[11.5px] leading-relaxed text-faint">
            Aucune sanction enregistree pour ce joueur. Les sanctions reelles remontees par l’agent
            apparaitront ici.
          </p>
        ) : (
          <ul className="space-y-2">
            {sanctions.map((sanction) => {
              const status = sanctionStatus(sanction, now);
              const meta = STATUS_META[status];
              return (
                <li key={sanction.id} className="rounded-lg border border-line bg-base/40 p-2.5">
                  <div className="flex items-center gap-2">
                    <Ban className="h-3.5 w-3.5 shrink-0 text-danger" />
                    <span className="truncate text-[12px] font-medium text-ink">
                      {playerSanctionTypeLabel(sanction.type)}
                    </span>
                    <Badge tone={meta.tone} className="ml-auto shrink-0">
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-faint">{sanction.reason}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-faint">
                    <span>{sanction.createdByLabel ? `Par ${sanction.createdByLabel}` : 'Auteur inconnu'}</span>
                    <span>·</span>
                    <span title={formatDateTime(sanction.createdAt)}>{formatRelative(sanction.createdAt)}</span>
                  </div>
                  {status === 'ACTIVE' && sanction.expiresAt ? (
                    <p className="mt-1 text-[10.5px] text-faint">
                      Expire le {formatDateTime(sanction.expiresAt)}
                    </p>
                  ) : null}
                  {status === 'EXPIRED' && sanction.expiresAt ? (
                    <p className="mt-1 text-[10.5px] text-faint">
                      Expirée le {formatDateTime(sanction.expiresAt)}
                    </p>
                  ) : null}
                  {status === 'REVOKED' && sanction.revokedAt ? (
                    <p className="mt-1 text-[10.5px] leading-relaxed text-faint">
                      Levée {sanction.revokedByLabel ? `par ${sanction.revokedByLabel} ` : ''}le{' '}
                      {formatDateTime(sanction.revokedAt)}
                      {sanction.revokedReason ? ` — ${sanction.revokedReason}` : ''}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
