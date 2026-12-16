'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Clock,
  Eye,
  Gamepad2,
  LogOut,
  MapPin,
  MessageSquare,
  Monitor,
  Play,
  ShieldAlert,
  Skull,
  Snowflake,
  Square,
  Users,
} from 'lucide-react';
import { steamAccountStatusLabel, type PlayerSteamAccountSummary, type SteamAccountStatus } from '@redcore/shared';
import { api, apiUrl, errorMessage } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { formatBytes, formatDateTime, formatDuration, formatRelative } from '@/lib/format';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

const STEAM_STATUS_TONES: Record<SteamAccountStatus, 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'muted',
};

interface LivePlayerInfo {
  serverId: string;
  serverName: string;
  job: string | null;
  ping: number | null;
  position?: { x: number; y: number; z: number } | null;
}

interface PlayerDetail {
  player: {
    id: string;
    steamId: string;
    steamId32: string | null;
    name: string;
    firstSeenAt: string;
    lastSeenAt: string;
    totalPlaytimeSec: number;
    riskScore: number;
    notes: string | null;
    online: boolean;
    live: LivePlayerInfo | null;
  };
  identities: { name: string; firstSeenAt: string; lastSeenAt: string }[];
  sessions: {
    id: string;
    serverId?: string;
    serverName: string;
    startedAt: string;
    endedAt: string | null;
    durationSec: number | null;
  }[];
  jobStats: { job: string; seconds: number }[];
  steamAccount: PlayerSteamAccountSummary | null;
  sanctions: {
    id: string;
    type: string;
    reason: string;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
  }[];
}

interface ScreenFrame {
  imageBase64: string;
  mimeType: string;
  capturedAt: string;
  width: number | null;
  height: number | null;
  bytes: number;
}

interface ScreenResponse {
  online: boolean;
  serverId: string | null;
  frame: ScreenFrame | null;
  frameTtlSec: number;
}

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

export default function PlayerDetailPage(): React.ReactElement {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const toast = useToast();
  const { can } = useSession();
  const canViewSteam = can('steam-accounts.view');
  const canScreen = can('players.screen');
  const canAct = can('players.action');
  const canSanction = can('sanctions.manage');

  const { data, loading, error, reload } = useAsync<PlayerDetail>(() => api<PlayerDetail>(`/players/${id}`), [id]);

  const [watching, setWatching] = React.useState(false);
  const [screen, setScreen] = React.useState<ScreenResponse | null>(null);
  const [screenBusy, setScreenBusy] = React.useState(false);
  const [screenError, setScreenError] = React.useState<string | null>(null);
  const [screenTimedOut, setScreenTimedOut] = React.useState(false);

  const [action, setAction] = React.useState<ActionState | null>(null);
  const [actionBusy, setActionBusy] = React.useState(false);

  const [sanctionOpen, setSanctionOpen] = React.useState(false);
  const [sanctionForm, setSanctionForm] = React.useState<SanctionFormState>(EMPTY_SANCTION_FORM);
  const [sanctionBusy, setSanctionBusy] = React.useState(false);
  const [sanctionError, setSanctionError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!watching) return undefined;
    let cancelled = false;

    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await api<ScreenResponse>(`/players/${id}/screen`);
        if (cancelled) return;
        setScreen(response);
        if (!response.online) {
          setWatching(false);
          setScreenError("Le joueur s’est déconnecté : observation arrêtée.");
        }
      } catch (caught) {
        if (!cancelled) setScreenError(errorMessage(caught));
      }
    };

    const renew = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        await api(`/players/${id}/screen/watch`, {
          method: 'POST',
          body: JSON.stringify({ active: true }),
        });
      } catch (caught) {
        if (!cancelled) setScreenError(errorMessage(caught));
      }
    };

    void renew();
    void refresh();
    const frameTimer = window.setInterval(() => void refresh(), 1000);
    const leaseTimer = window.setInterval(() => void renew(), 4000);

    return () => {
      cancelled = true;
      window.clearInterval(frameTimer);
      window.clearInterval(leaseTimer);
      // Relâche immédiatement l'observation ; le bail serveur expire aussi seul.
      void fetch(apiUrl(`/players/${id}/screen/watch`), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ active: false }),
      }).catch(() => undefined);
    };
  }, [watching, id]);

  React.useEffect(() => {
    if (!watching) {
      setScreenTimedOut(false);
      return undefined;
    }
    if (screen?.frame) {
      setScreenTimedOut(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setScreenTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, [watching, screen?.frame?.capturedAt]);

  if (loading && !data) return <LoadingBlock label="Chargement du dossier joueur…" />;

  if (!data) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          title="Joueur introuvable"
          description={error ?? "Ce dossier n'existe pas dans l'annuaire."}
          action={
            <Link href="/players">
              <Button size="sm" variant="primary">
                Retour aux joueurs
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const { player } = data;
  const steamAccount = canViewSteam ? data.steamAccount : null;
  const liveServerId = player.live?.serverId ?? null;
  const canActNow = canAct && player.online && Boolean(liveServerId);
  const showScreen = canScreen;
  const showActions = canAct || canSanction;
  const screenSrc = screen?.frame ? `data:${screen.frame.mimeType};base64,${screen.frame.imageBase64}` : null;
  const actionMeta = action ? PLAYER_ACTIONS[action.type] : null;
  const actionReady = (() => {
    if (!action || !actionMeta) return false;
    if (actionMeta.text === 'message') return action.text.trim().length > 0;
    if (actionMeta.coords) {
      return [action.x, action.y, action.z].every((value) => value.trim() !== '' && Number.isFinite(Number(value)));
    }
    return true;
  })();

  const startScreen = async () => {
    setScreenBusy(true);
    setScreenError(null);
    setScreenTimedOut(false);
    try {
      await api(`/players/${id}/screen/watch`, {
        method: 'POST',
        body: JSON.stringify({ active: true }),
      });
      setScreen(null);
      setWatching(true);
    } catch (caught) {
      const message = errorMessage(caught);
      setScreenError(message);
      toast.error('Observation impossible', message);
    } finally {
      setScreenBusy(false);
    }
  };

  const stopScreen = () => {
    setWatching(false);
    setScreen(null);
    setScreenError(null);
    setScreenTimedOut(false);
  };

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
    if (!action || !actionMeta || !liveServerId) return;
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
    } catch (caught) {
      toast.error('Action impossible', errorMessage(caught));
    } finally {
      setActionBusy(false);
    }
  };

  const openSanction = () => {
    setSanctionError(null);
    setSanctionForm({
      ...EMPTY_SANCTION_FORM,
      scope: liveServerId ? 'SERVER' : 'NETWORK',
    });
    setSanctionOpen(true);
  };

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
          steamId: player.steamId,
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
      setSanctionOpen(false);
      await reload(true);
    } catch (caught) {
      setSanctionError(errorMessage(caught));
    } finally {
      setSanctionBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div>
        <Link href="/players" className="inline-flex items-center gap-1.5 text-[11.5px] text-faint hover:text-muted">
          <ArrowLeft className="h-3.5 w-3.5" /> Joueurs
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-raised text-[13px] font-semibold text-muted">
            {player.name.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-semibold tracking-tight text-ink">{player.name}</h1>
              {player.online ? (
                <Badge tone="success" dot>
                  En ligne{player.live ? ` · ${player.live.serverName}` : ''}
                </Badge>
              ) : (
                <Badge tone="muted">Hors ligne</Badge>
              )}
              {player.riskScore > 0 ? <Badge tone="warning">Risque {player.riskScore}</Badge> : null}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-faint">
              SteamID64 {player.steamId}
              {player.steamId32 ? ` · SteamID32 ${player.steamId32}` : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Temps de jeu" value={formatDuration(player.totalPlaytimeSec)} hint="Cumul des sessions closes" icon={<Clock className="h-3.5 w-3.5" />} />
        <StatCard label="Premiere connexion" value={formatDateTime(player.firstSeenAt)} hint="Agent REDCORE" icon={<Users className="h-3.5 w-3.5" />} />
        <StatCard label="Derniere connexion" value={formatRelative(player.lastSeenAt)} hint={formatDateTime(player.lastSeenAt)} />
        <StatCard
          label="Metier actuel"
          value={player.live?.job ?? '—'}
          hint={player.live?.ping !== null && player.live ? `${player.live.ping} ms` : 'hors ligne'}
          icon={<Gamepad2 className="h-3.5 w-3.5" />}
          tone="accent"
        />
      </div>

      {showScreen || showActions ? (
        <div className="grid gap-3 lg:grid-cols-5">
          {showScreen ? (
            <Card className={showActions ? 'overflow-hidden lg:col-span-3' : 'overflow-hidden lg:col-span-5'}>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Monitor className="h-4 w-4 text-accent-bright" /> Écran en jeu
                  </span>
                }
                subtitle={
                  watching
                    ? 'Flux d’images JPEG (environ 1 image/s), visible uniquement sur cette page.'
                    : 'Observation à la demande, réservée aux porteurs de la permission players.screen.'
                }
                action={
                  watching ? (
                    <Badge tone="success" dot>
                      En direct
                    </Badge>
                  ) : null
                }
              />
              <CardBody className="space-y-3">
                {!player.online ? (
                  <InlineNotice tone="info">
                    Le joueur est hors ligne : le suivi de l’écran sera disponible à sa prochaine connexion.
                  </InlineNotice>
                ) : null}

                <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-black">
                  {watching && screenSrc ? (
                    <img
                      src={screenSrc}
                      alt={`Écran en jeu de ${player.name}`}
                      className="h-full w-full object-contain"
                    />
                  ) : watching ? (
                    <div className="px-6 text-center">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
                      <p className="mt-3 text-[12px] text-muted">En attente de la première image…</p>
                      <p className="mt-1 text-[11px] text-faint">
                        Le joueur doit être en jeu, menu Échap fermé, avec l’addon REDCORE 0.2.5 chargé.
                      </p>
                    </div>
                  ) : (
                    <div className="px-6 text-center">
                      <Eye className="mx-auto h-6 w-6 text-faint" />
                      <p className="mt-2 text-[12px] text-muted">Écran non observé.</p>
                      <p className="mt-1 text-[11px] text-faint">
                        Cliquez sur « Regarder l’écran » pour demander une capture au joueur.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-faint">
                    {screen?.frame
                      ? `Dernière image ${formatRelative(screen.frame.capturedAt)} · ${
                          screen.frame.width && screen.frame.height
                            ? `${screen.frame.width}×${screen.frame.height} · `
                            : ''
                        }${formatBytes(screen.frame.bytes)}`
                      : watching
                        ? 'Aucune image reçue pour le moment.'
                        : 'Aucune capture en cours.'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {watching ? (
                      <Button size="sm" variant="danger" onClick={stopScreen}>
                        <Square className="h-3.5 w-3.5" /> Arrêter
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={screenBusy}
                        disabled={!player.online}
                        onClick={() => void startScreen()}
                      >
                        <Eye className="h-3.5 w-3.5" /> Regarder l’écran
                      </Button>
                    )}
                  </div>
                </div>

                {screenError ? <InlineNotice tone="danger">{screenError}</InlineNotice> : null}
                {watching && screenTimedOut && !screen?.frame ? (
                  <InlineNotice tone="warning">
                    Aucune image reçue pour le moment. Vérifiez que le serveur exécute bien l’addon REDCORE 0.2.5, que le
                    joueur a le menu Échap fermé et que la capture ne dépasse pas la taille maximale (580 Ko).
                  </InlineNotice>
                ) : null}

                <p className="text-[11px] leading-relaxed text-faint">
                  Le joueur reçoit un message en jeu et un bandeau pendant l’observation. Les images sont éphémères
                  (mémoire serveur, jamais enregistrées) et chaque observation est inscrite au journal d’audit.
                  Limite : les incrustations Steam/Discord ne sont pas capturées et l’image reste noire si le menu
                  Échap est ouvert.
                </p>
              </CardBody>
            </Card>
          ) : null}

          {showActions ? (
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
                  <Button size="sm" variant="outline" className="w-full" onClick={openSanction}>
                    <Ban className="h-3.5 w-3.5" /> Sanctionner (avertissement, jail, mute, ban…)
                  </Button>
                ) : null}

                {!canAct && !canSanction ? (
                  <p className="text-[11.5px] leading-relaxed text-faint">
                    Les permissions players.action ou sanctions.manage sont requises pour agir sur ce joueur.
                  </p>
                ) : null}

                <p className="text-[11px] leading-relaxed text-faint">
                  Chaque action est journalisée dans l’audit. Les actions en jeu nécessitent l’addon REDCORE 0.2.5 (ou
                  plus) chargé sur le serveur.
                </p>
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Sessions" subtitle="Historique des connexions remontees par les agents" />
          {data.sessions.length === 0 ? (
            <EmptyState title="Aucune session" description="Les sessions sont creees a la connexion du joueur." className="py-8" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Serveur</Th>
                  <Th>Debut</Th>
                  <Th>Fin</Th>
                  <Th>Duree</Th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.map((session) => (
                  <tr key={session.id}>
                    <Td>{session.serverName}</Td>
                    <Td>{formatDateTime(session.startedAt)}</Td>
                    <Td>{session.endedAt ? formatDateTime(session.endedAt) : <Badge tone="success">En cours</Badge>}</Td>
                    <Td>{formatDuration(session.durationSec)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader
              title="Compte Steam"
              action={
                canViewSteam ? (
                  steamAccount ? (
                    <Badge tone={STEAM_STATUS_TONES[steamAccount.status]} dot>
                      {steamAccountStatusLabel(steamAccount.status)}
                    </Badge>
                  ) : (
                    <Badge tone="muted">Non inscrit</Badge>
                  )
                ) : null
              }
            />
            <CardBody className="space-y-2.5">
              {!canViewSteam ? (
                <p className="text-[11.5px] leading-relaxed text-faint">
                  Permission steam-accounts.view requise pour consulter le compte Steam.
                </p>
              ) : steamAccount ? (
                <>
                  <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                    <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-accent-bright" />
                    <span className="truncate">{steamAccount.displayName}</span>
                  </div>
                  <Link
                    href={`/modules/steam-accounts?q=${encodeURIComponent(steamAccount.steamId)}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-raised px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    Ouvrir dans le registre Steam <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {steamAccount.status !== 'ACTIVE' ? (
                    <p className="text-[11px] leading-relaxed text-faint">
                      Espace joueur et envoi de récompense bloqués ; connexion au serveur de jeu non bloquée. Ce blocage de l’espace joueur concerne les joueurs qui l’ont déjà ouvert ou qui tentent de s’y connecter.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-[11.5px] leading-relaxed text-faint">Aucun compte Steam lié à ce dossier.</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Identites" subtitle="Historique des pseudonymes observes" />
            <CardBody className="space-y-2">
              {data.identities.length === 0 ? (
                <p className="text-[11.5px] text-faint">Aucun pseudonyme enregistre.</p>
              ) : (
                data.identities.map((identity) => (
                  <div key={identity.name} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] text-ink">{identity.name}</span>
                    <span className="shrink-0 text-[10.5px] text-faint">{formatRelative(identity.lastSeenAt)}</span>
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Sanctions" subtitle="Historique des sanctions synchronisees par l'agent" />
            <CardBody>
              {data.sanctions.length === 0 ? (
                <p className="text-[11.5px] leading-relaxed text-faint">
                  Aucune sanction enregistree pour ce joueur. Les sanctions reelles remontees par l’agent
                  apparaitront ici.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.sanctions.map((sanction) => (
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
        </div>
      </div>

      <Card>
        <CardHeader title="Metiers joues" subtitle="Temps cumule par metier (agent)" />
        <CardBody>
          {data.jobStats.length === 0 ? (
            <InlineNotice tone="info">
              Le suivi du temps par metier sera alimente en Phase 4 (DarkRP). Aucune valeur n’est inventee.
            </InlineNotice>
          ) : (
            <div className="space-y-2">
              {data.jobStats.map((stat) => (
                <div key={stat.job} className="flex items-center justify-between gap-3 text-[12px]">
                  <span className="text-muted">{stat.job}</span>
                  <span className="font-mono text-[11px] text-faint">{formatDuration(stat.seconds)}</span>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <div className="flex items-center gap-2 text-[10.5px] text-faint">
        <ShieldAlert className="h-3.5 w-3.5" />
        Les donnees de ce dossier proviennent des agents connectes. La capture d’ecran est reservee a la permission
        players.screen, signalee au joueur en jeu et jamais conservee sur disque.
      </div>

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
              disabled={!actionReady || !liveServerId}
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

      <Modal
        open={sanctionOpen}
        onClose={() => {
          if (!sanctionBusy) setSanctionOpen(false);
        }}
        title="Sanctionner le joueur"
        description={`${player.name} — ${player.steamId}. La sanction est enregistrée, auditée puis synchronisée aux agents.`}
        closeDisabled={sanctionBusy}
        footer={
          <>
            <Button size="sm" variant="ghost" disabled={sanctionBusy} onClick={() => setSanctionOpen(false)}>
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
                {liveServerId && player.live ? (
                  <option value="SERVER">Serveur actuel — {player.live.serverName}</option>
                ) : null}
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
    </div>
  );
}
