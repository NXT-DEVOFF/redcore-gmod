'use client';

import * as React from 'react';
import { Ban } from 'lucide-react';
import { formatRelative } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui';
import type { PlayerDetail } from './types';

export interface PlayerSanctionsCardProps {
  sanctions: PlayerDetail['sanctions'];
}

export function PlayerSanctionsCard({ sanctions }: PlayerSanctionsCardProps): React.ReactElement {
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
            {sanctions.map((sanction) => (
              <li key={sanction.id} className="rounded-lg border border-line bg-base/40 p-2.5">
                <div className="flex items-center gap-2">
                  <Ban className="h-3.5 w-3.5 text-danger" />
                  <span className="text-[12px] font-medium text-ink">{sanction.type}</span>
                  <span className="ml-auto text-[10px] text-faint">{formatRelative(sanction.createdAt)}</span>
                </div>
                <p className="mt-1 text-[11px] text-faint">{sanction.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
