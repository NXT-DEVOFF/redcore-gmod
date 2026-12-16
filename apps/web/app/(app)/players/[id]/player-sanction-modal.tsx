'use client';

import * as React from 'react';
import { api, errorMessage } from '@/lib/api';
import { useToast } from '@/components/toast';
import {
  Button,
  Field,
  InlineNotice,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui';
import type { LivePlayerInfo } from './types';

const SANCTION_TYPES = [
  ['WARN', 'Avertissement'],
  ['KICK', 'Expulsion'],
  ['JAIL', 'Jail'],
  ['MUTE', 'Mute vocal / chat'],
  ['GAG', 'Gag chat'],
  ['TEMPBAN', 'Bannissement temporaire'],
  ['BAN', 'Bannissement définitif'],
  ['BLACKLIST', 'Blacklist réseau'],
] as const;

interface SanctionFormState {
  type: string;
  scope: 'SERVER' | 'NETWORK';
  expiresInHours: string;
  reason: string;
  applyImmediately: boolean;
}

const EMPTY_SANCTION_FORM: SanctionFormState = {
  type: 'WARN',
  scope: 'NETWORK',
  expiresInHours: '',
  reason: '',
  applyImmediately: true,
};

export interface PlayerSanctionModalProps {
  playerName: string;
  steamId: string;
  live: Pick<LivePlayerInfo, 'serverId' | 'serverName'> | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

export function PlayerSanctionModal({
  playerName,
  steamId,
  live,
  onClose,
  onSaved,
}: PlayerSanctionModalProps): React.ReactElement {
  const toast = useToast();
  const liveServerId = live?.serverId ?? null;
  const [sanctionForm, setSanctionForm] = React.useState<SanctionFormState>(() => ({
    ...EMPTY_SANCTION_FORM,
    scope: live?.serverId ? 'SERVER' : 'NETWORK',
  }));
  const [sanctionBusy, setSanctionBusy] = React.useState(false);
  const [sanctionError, setSanctionError] = React.useState<string | null>(null);

  const hoursValue = sanctionForm.expiresInHours.trim();
  const parsedHours = /^\d+$/.test(hoursValue) ? Number.parseInt(hoursValue, 10) : Number.NaN;
  const hoursValid =
    hoursValue === ''
      ? sanctionForm.type !== 'TEMPBAN'
      : Number.isInteger(parsedHours) && parsedHours >= 1 && parsedHours <= 8760;
  const sanctionScope: 'SERVER' | 'NETWORK' =
    sanctionForm.scope === 'SERVER' && liveServerId ? 'SERVER' : 'NETWORK';
  const sanctionReady =
    sanctionForm.reason.trim().length >= 3 &&
    hoursValid &&
    (sanctionForm.scope !== 'SERVER' || Boolean(liveServerId));

  const submitSanction = async () => {
    if (!sanctionReady) return;
    setSanctionError(null);
    setSanctionBusy(true);
    try {
      const response = await api<{ agentsSynced: number; kickCommandId: string | null }>('/sanctions', {
        method: 'POST',
        body: JSON.stringify({
          type: sanctionForm.type,
          scope: sanctionScope,
          steamId,
          reason: sanctionForm.reason.trim(),
          ...(sanctionScope === 'SERVER' && liveServerId ? { serverId: liveServerId } : {}),
          ...(hoursValue ? { expiresInHours: parsedHours } : {}),
          applyImmediately: sanctionForm.applyImmediately,
        }),
      });
      toast.success(
        'Sanction enregistrée',
        `${response.agentsSynced} agent(s) resynchronisé(s)${response.kickCommandId ? ' · expulsion immédiate filée' : ''}.`,
      );
      onClose();
      await onSaved();
    } catch (caught) {
      setSanctionError(errorMessage(caught));
    } finally {
      setSanctionBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!sanctionBusy) onClose();
      }}
      title="Sanctionner le joueur"
      description={`${playerName} — ${steamId}. La sanction est enregistrée, auditée puis synchronisée aux agents.`}
      closeDisabled={sanctionBusy}
      footer={
        <>
          <Button size="sm" variant="ghost" disabled={sanctionBusy} onClick={onClose}>
            Annuler
          </Button>
          <Button
            size="sm"
            variant={sanctionForm.type === 'BAN' || sanctionForm.type === 'TEMPBAN' || sanctionForm.type === 'BLACKLIST' ? 'danger' : 'primary'}
            loading={sanctionBusy}
            disabled={!sanctionReady}
            onClick={() => void submitSanction()}
          >
            Appliquer
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type" required>
            <Select
              value={sanctionForm.type}
              onChange={(event) => setSanctionForm((current) => ({ ...current, type: event.target.value }))}
            >
              {SANCTION_TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Portée" required>
            <Select
              value={sanctionScope}
              onChange={(event) =>
                setSanctionForm((current) => ({ ...current, scope: event.target.value as 'SERVER' | 'NETWORK' }))
              }
            >
              <option value="NETWORK">Réseau entier</option>
              {live ? <option value="SERVER">Serveur actuel — {live.serverName}</option> : null}
            </Select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Durée (heures)"
            hint={sanctionForm.type === 'TEMPBAN' ? 'Obligatoire pour un bannissement temporaire.' : 'Vide = permanente.'}
          >
            <Input
              type="number"
              min={1}
              max={8760}
              value={sanctionForm.expiresInHours}
              onChange={(event) =>
                setSanctionForm((current) => ({ ...current, expiresInHours: event.target.value }))
              }
              placeholder="72"
            />
          </Field>
          <div>
            <span className="mb-1.5 flex items-center gap-1 text-[12px] font-medium text-muted">Application immédiate</span>
            <label className="flex h-10 items-center gap-2 rounded-lg border border-line bg-base px-2.5 text-[12px] text-muted">
              <input
                type="checkbox"
                checked={sanctionForm.applyImmediately}
                onChange={(event) =>
                  setSanctionForm((current) => ({ ...current, applyImmediately: event.target.checked }))
                }
              />
              Expulser si le joueur est en ligne
            </label>
          </div>
        </div>

        <Field label="Motif" required hint="3 caractères minimum, visible dans l’historique et l’audit.">
          <Textarea
            value={sanctionForm.reason}
            maxLength={1000}
            onChange={(event) => setSanctionForm((current) => ({ ...current, reason: event.target.value }))}
            placeholder="Motif précis, règles enfreintes, contexte…"
            className="min-h-20"
          />
        </Field>

        {sanctionForm.scope === 'SERVER' && !liveServerId ? (
          <InlineNotice tone="warning">
            Le joueur n’est pas connecté : seule une sanction réseau peut être créée pour le moment.
          </InlineNotice>
        ) : null}
        {sanctionError ? <InlineNotice tone="danger">{sanctionError}</InlineNotice> : null}
      </div>
    </Modal>
  );
}
