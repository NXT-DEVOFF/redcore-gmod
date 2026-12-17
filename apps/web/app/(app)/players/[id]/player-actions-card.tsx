'use client';

import * as React from 'react';
import { Ban, LogOut, MapPin, MessageSquare, Play, ShieldAlert, Skull, Snowflake } from 'lucide-react';
import { MIN_AGENT_VERSION } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useToast } from '@/components/toast';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  InlineNotice,
  Input,
  Modal,
  Textarea,
} from '@/components/ui';
import type { PlayerActionsTarget } from './types';

type PlayerActionType = 'MESSAGE' | 'KICK' | 'FREEZE' | 'UNFREEZE' | 'SLAY' | 'TELEPORT';

const PLAYER_ACTIONS: Record<
  PlayerActionType,
  { label: string; title: string; description: string; confirm: string; danger?: boolean; text?: 'message' | 'reason'; coords?: boolean }
> = {
  MESSAGE: {
    label: 'Message',
    title: 'Envoyer un message',
    description: 'Le message est affiché dans le chat du joueur.',
    confirm: 'Envoyer',
    text: 'message',
  },
  KICK: {
    label: 'Expulser',
    title: 'Expulser le joueur',
    description: 'Le joueur sera déconnecté du serveur par l’agent.',
    confirm: 'Expulser',
    danger: true,
    text: 'reason',
  },
  FREEZE: {
    label: 'Freeze',
    title: 'Figer le joueur',
    description: 'Le joueur ne pourra plus se déplacer tant qu’il n’est pas libéré.',
    confirm: 'Figer',
  },
  UNFREEZE: {
    label: 'Libérer',
    title: 'Libérer le joueur',
    description: 'Le joueur pourra de nouveau se déplacer.',
    confirm: 'Libérer',
  },
  SLAY: {
    label: 'Slay',
    title: 'Slay le joueur',
    description: 'Le joueur sera tué immédiatement en jeu.',
    confirm: 'Slay',
    danger: true,
  },
  TELEPORT: {
    label: 'Téléporter',
    title: 'Téléporter le joueur',
    description: 'Coordonnées de destination dans la carte actuelle (unités Source).',
    confirm: 'Téléporter',
    coords: true,
  },
};

interface ActionState {
  type: PlayerActionType;
  text: string;
  x: string;
  y: string;
  z: string;
}

export interface PlayerActionsCardProps {
  player: PlayerActionsTarget;
  canAct: boolean;
  canSanction: boolean;
  agentReady?: boolean;
  onSanctionClick: () => void;
  onChanged?: () => void | Promise<void>;
}

export function PlayerActionsCard({
  player,
  canAct,
  canSanction,
  agentReady = true,
  onSanctionClick,
  onChanged,
}: PlayerActionsCardProps): React.ReactElement {
  const toast = useToast();
  const [action, setAction] = React.useState<ActionState | null>(null);
  const [actionBusy, setActionBusy] = React.useState(false);

  const liveServerId = player.live?.serverId ?? null;
  const canActNow = canAct && player.online && Boolean(liveServerId) && agentReady;
  const actionMeta = action ? PLAYER_ACTIONS[action.type] : null;
  const actionReady = (() => {
    if (!action || !actionMeta) return false;
    if (actionMeta.text === 'message') return action.text.trim().length > 0;
    if (actionMeta.coords) {
      return [action.x, action.y, action.z].every((value) => value.trim() !== '' && Number.isFinite(Number(value)));
    }
    return true;
  })();

  const openAction = (type: PlayerActionType) => {
    const position = player.live?.position;
    setAction({
      type,
      text: '',
      x: position ? String(Math.round(position.x)) : '',
      y: position ? String(Math.round(position.y)) : '',
      z: position ? String(Math.round(position.z)) : '',
    });
  };

  const submitAction = async () => {
    if (!action || !actionMeta || !liveServerId || !agentReady) return;
    setActionBusy(true);
    try {
      let payload: Record<string, unknown> = { steamId: player.steamId };
      if (action.type === 'MESSAGE') {
        const text = action.text.trim();
        if (!text) return;
        payload.text = text;
      } else if (action.type === 'KICK') {
        payload.reason = action.text.trim() || 'Décision administrative';
      } else if (action.type === 'TELEPORT') {
        const x = Number(action.x);
        const y = Number(action.y);
        const z = Number(action.z);
        if (![x, y, z].every(Number.isFinite)) {
          toast.error('Coordonnées invalides', 'Renseignez trois nombres valides.');
          return;
        }
        payload = { steamId: player.steamId, x, y, z };
      }

      await api(`/servers/${liveServerId}/commands`, {
        method: 'POST',
        body: JSON.stringify({ type: action.type, payload }),
      });
      toast.success(`${actionMeta.label} envoyé à l’agent`, 'L’action sera exécutée au prochain cycle de l’agent (quelques secondes).');
      setAction(null);
      void onChanged?.();
    } catch (caught) {
      toast.error('Action impossible', errorMessage(caught));
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <>
      <Card className="lg:col-span-2">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-accent-bright" /> Actions sur le joueur
            </span>
          }
          subtitle="Envoyées à l’agent du serveur et appliquées en quelques secondes."
        />
        <CardBody className="space-y-3">
          {!player.online || !liveServerId ? (
            <InlineNotice tone="info">
              Le joueur doit être connecté sur un serveur dont l’agent est en ligne pour recevoir une action en jeu.
            </InlineNotice>
          ) : !agentReady ? (
            <InlineNotice tone="warning">
              Actions en jeu indisponibles : l’agent GMod doit être en ligne avec la version {MIN_AGENT_VERSION} ou
              plus.
            </InlineNotice>
          ) : null}

          {canAct ? (
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="secondary" disabled={!canActNow} onClick={() => openAction('MESSAGE')}>
                <MessageSquare className="h-3.5 w-3.5" /> Message
              </Button>
              <Button size="sm" variant="danger" disabled={!canActNow} onClick={() => openAction('KICK')}>
                <LogOut className="h-3.5 w-3.5" /> Expulser
              </Button>
              <Button size="sm" variant="secondary" disabled={!canActNow} onClick={() => openAction('FREEZE')}>
                <Snowflake className="h-3.5 w-3.5" /> Freeze
              </Button>
              <Button size="sm" variant="secondary" disabled={!canActNow} onClick={() => openAction('UNFREEZE')}>
                <Play className="h-3.5 w-3.5" /> Libérer
              </Button>
              <Button size="sm" variant="danger" disabled={!canActNow} onClick={() => openAction('SLAY')}>
                <Skull className="h-3.5 w-3.5" /> Slay
              </Button>
              <Button size="sm" variant="secondary" disabled={!canActNow} onClick={() => openAction('TELEPORT')}>
                <MapPin className="h-3.5 w-3.5" /> Téléporter
              </Button>
            </div>
          ) : null}

          {canSanction ? (
            <Button size="sm" variant="outline" className="w-full" onClick={onSanctionClick}>
              <Ban className="h-3.5 w-3.5" /> Sanctionner (avertissement, jail, mute, ban…)
            </Button>
          ) : null}

          <p className="text-[11px] leading-relaxed text-faint">
            Chaque action est journalisée dans l’audit. Les actions en jeu nécessitent l’addon REDCORE {MIN_AGENT_VERSION} (ou
            plus) chargé sur le serveur.
          </p>
        </CardBody>
      </Card>

      <Modal
        open={Boolean(action)}
        onClose={() => {
          if (!actionBusy) setAction(null);
        }}
        title={actionMeta?.title ?? ''}
        description={actionMeta ? `${player.name} — ${actionMeta.description}` : undefined}
        closeDisabled={actionBusy}
        footer={
          <>
            <Button size="sm" variant="ghost" disabled={actionBusy} onClick={() => setAction(null)}>
              Annuler
            </Button>
            <Button
              size="sm"
              variant={actionMeta?.danger ? 'danger' : 'primary'}
              loading={actionBusy}
              disabled={!actionReady || !liveServerId || !agentReady}
              onClick={() => void submitAction()}
            >
              {actionMeta?.confirm ?? 'Confirmer'}
            </Button>
          </>
        }
      >
        {action && actionMeta ? (
          <div className="space-y-3">
            {actionMeta.text ? (
              <Field
                label={actionMeta.text === 'message' ? 'Message' : 'Motif'}
                required={actionMeta.text === 'message'}
                hint={actionMeta.text === 'reason' ? 'Facultatif : un motif par défaut est utilisé s’il est vide.' : undefined}
              >
                <Textarea
                  value={action.text}
                  maxLength={480}
                  onChange={(event) => setAction((current) => (current ? { ...current, text: event.target.value } : current))}
                  placeholder={actionMeta.text === 'message' ? 'Message affiché au joueur…' : 'Motif de l’expulsion…'}
                  className="min-h-20"
                />
              </Field>
            ) : null}
            {actionMeta.coords ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {(['x', 'y', 'z'] as const).map((axis) => (
                  <Field key={axis} label={axis.toUpperCase()} required>
                    <Input
                      type="number"
                      step="any"
                      value={action[axis]}
                      onChange={(event) =>
                        setAction((current) => (current ? { ...current, [axis]: event.target.value } : current))
                      }
                    />
                  </Field>
                ))}
              </div>
            ) : null}
            <InlineNotice tone={actionMeta.danger ? 'danger' : 'info'}>
              Cette action est journalisée dans le journal d’audit et appliquée par l’agent du serveur.
            </InlineNotice>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
