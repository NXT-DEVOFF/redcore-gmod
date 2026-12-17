'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Clock, Gamepad2, ShieldAlert, Users } from 'lucide-react';
import {
  agentVersionStatus,
  steamAccountStatusLabel,
  type PlayersUpdatedEvent,
  type SteamAccountStatus,
} from '@redcore/shared';
import { api } from '@/lib/api';
import { useRouteId } from '@/lib/route-id';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { useSession } from '@/lib/session';
import { formatDateTime, formatDuration, formatRelative } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  InlineNotice,
  LoadingBlock,
  StatCard,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { PlayerActionsCard } from './player-actions-card';
import { PlayerAgentBadge, PlayerAgentNotice } from './player-agent-notice';
import { PlayerSanctionModal } from './player-sanction-modal';
import { PlayerSanctionsCard } from './player-sanctions-card';
import { PlayerScreenCard } from './player-screen-card';
import { PlayerModerationLogCard } from './player-moderation-log-card';
import type { PlayerAgentStatus, PlayerDetail } from './types';

const STEAM_STATUS_TONES: Record<SteamAccountStatus, 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'muted',
};

function applyAgentSnapshot(
  agent: PlayerAgentStatus,
  snapshot: Pick<PlayersUpdatedEvent, 'agentVersion' | 'at'>,
): PlayerAgentStatus {
  const version = snapshot.agentVersion ?? agent.version;
  return {
    ...agent,
    online: true,
    version,
    ...agentVersionStatus(version),
    lastSeenAt: snapshot.at ?? new Date().toISOString(),
  };
}

export default function PlayerDetailPage(): React.ReactElement {
  const id = useRouteId('players');
  const { can } = useSession();
  const canViewSteam = can('steam-accounts.view');
  const canScreen = can('players.screen');
  const canAct = can('players.action');
  const canSanction = can('sanctions.manage');

  const { data, loading, error, reload, setData } = useAsync<PlayerDetail>(() => api<PlayerDetail>(`/players/${id}`), [id]);
  const [sanctionOpen, setSanctionOpen] = React.useState(false);

  // Regroupe les rafraichissements provoques par plusieurs evenements proches.
  const refreshTimer = React.useRef<number | null>(null);
  const scheduleReload = React.useCallback(() => {
    if (refreshTimer.current !== null) return;
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      void reload(true);
    }, 200);
  }, [reload]);
  React.useEffect(
    () => () => {
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
    },
    [],
  );

  const { connected } = useRealtime({
    onPlayers: (payload) => {
      const current = data;
      if (!current) return;
      const liveServerId = current.player.live?.serverId ?? null;
      const entry = payload.players.find((candidate) => candidate.steamId === current.player.steamId);

      if (entry) {
        if (liveServerId === payload.serverId && current.player.live) {
          // Meme serveur : le snapshot de l'agent met a jour le ping et le metier sans attendre l'API.
          setData((previous) => {
            if (!previous.player.live || previous.player.live.serverId !== payload.serverId) return previous;
            const agent =
              previous.agent && previous.agent.serverId === payload.serverId
                ? applyAgentSnapshot(previous.agent, payload)
                : previous.agent;
            return {
              ...previous,
              agent,
              player: {
                ...previous.player,
                online: true,
                live: {
                  ...previous.player.live,
                  job: entry.job ?? null,
                  ping: entry.ping ?? null,
                  position: entry.position ?? null,
                },
              },
            };
          });
        } else {
          // Connexion ou changement de serveur : le nom du serveur et l'agent doivent etre recharges.
          scheduleReload();
        }
        return;
      }

      if (current.player.online && liveServerId === payload.serverId) {
        // Le joueur a quitte le serveur courant : statut, session et agent a recharger.
        scheduleReload();
        return;
      }

      if (current.agent?.serverId === payload.serverId) {
        // Le joueur est hors ligne mais l'agent de son dernier serveur repond encore.
        setData((previous) => {
          const agent = previous.agent;
          if (!agent || agent.serverId !== payload.serverId) return previous;
          return { ...previous, agent: applyAgentSnapshot(agent, payload) };
        });
      }
    },
    onSanctionsUpdated: (payload) => {
      if (data && payload.steamId === data.player.steamId) scheduleReload();
    },
    onAgentPresence: (payload) => {
      if (data?.agent?.serverId === payload.serverId) scheduleReload();
    },
    onServerUpdated: (payload) => {
      if (!payload.serverId || !data) return;
      const relevant = data.agent?.serverId === payload.serverId || data.player.live?.serverId === payload.serverId;
      if (relevant) scheduleReload();
    },
    onCommandResult: (payload) => {
      const knownAction = data?.moderationLog?.some(
        (entry) => entry.kind === 'ACTION' && entry.commandId === payload.commandId,
      );
      if (knownAction || data?.player.live?.serverId === payload.serverId) scheduleReload();
    },
  });
  const hasPendingActions = data?.moderationLog?.some(
    (entry) => entry.kind === 'ACTION' && (entry.status === 'PENDING' || entry.status === 'DELIVERED'),
  ) ?? false;
  // command:result n'est diffuse qu'aux porteurs de servers.console. Sans cette
  // permission, une socket connectee ne suffit pas : on garde le polling tant
  // qu'une action attend son resultat, uniquement quand l'onglet est visible.
  const receivesCommandResults = connected && can('servers.console');

  React.useEffect(() => {
    if (!hasPendingActions || receivesCommandResults) return undefined;
    const refresh = () => {
      if (document.visibilityState === 'visible') void reload(true);
    };
    const timer = window.setInterval(refresh, 8000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [hasPendingActions, receivesCommandResults, reload]);

  // Repli periodique (evenements manques, expiration des sanctions, onglet masque).
  React.useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void reload(true);
    };
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload]);

  // Sans nouveau heartbeat, l'agent passe hors ligne au bout du seuil serveur.
  const agentOnline = data?.agent?.online ?? false;
  const agentLastSeenAt = data?.agent?.lastSeenAt ?? null;
  const agentOfflineAfterSec = data?.agent?.offlineAfterSec ?? 0;
  React.useEffect(() => {
    if (!agentOnline || !agentLastSeenAt || agentOfflineAfterSec <= 0) return undefined;
    const lastSeenMs = Date.parse(agentLastSeenAt);
    if (!Number.isFinite(lastSeenMs)) return undefined;
    const remainingMs = lastSeenMs + agentOfflineAfterSec * 1000 + 1500 - Date.now();
    const timer = window.setTimeout(() => void reload(true), Math.min(Math.max(0, remainingMs), 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [agentOnline, agentLastSeenAt, agentOfflineAfterSec, reload]);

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
  const showScreen = canScreen;
  const showActions = canAct || canSanction;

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
              <PlayerAgentBadge agent={data.agent} />
              {player.riskScore > 0 ? <Badge tone="warning">Risque {player.riskScore}</Badge> : null}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-faint">
              SteamID64 {player.steamId}
              {player.steamId32 ? ` · SteamID32 ${player.steamId32}` : ''}
            </p>
          </div>
        </div>
      </div>

      <PlayerAgentNotice
        agent={data.agent}
        playerOnline={player.online}
        canViewServer={can('servers.view')}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Temps de jeu" value={formatDuration(player.totalPlaytimeSec)} hint="Cumul des sessions closes" icon={<Clock className="h-3.5 w-3.5" />} />
        <StatCard label="Premiere connexion" value={formatDateTime(player.firstSeenAt)} hint="Agent REDCORE" icon={<Users className="h-3.5 w-3.5" />} />
        <StatCard label="Derniere connexion" value={formatRelative(player.lastSeenAt)} hint={formatDateTime(player.lastSeenAt)} />
        <StatCard
          label="Metier actuel"
          value={player.live?.job ?? '—'}
          hint={
            player.live && player.live.ping !== null && player.live.ping !== undefined
              ? `${player.live.ping} ms`
              : player.online
                ? 'ping indisponible'
                : 'hors ligne'
          }
          icon={<Gamepad2 className="h-3.5 w-3.5" />}
          tone="accent"
        />
      </div>

      {showScreen || showActions ? (
        <div className="grid gap-3 lg:grid-cols-5">
          {showScreen ? (
            <PlayerScreenCard
              playerId={id}
              playerName={player.name}
              online={player.online}
              agentReady={Boolean(data.agent?.online && data.agent.versionSupported)}
              className={showActions ? 'overflow-hidden lg:col-span-3' : 'overflow-hidden lg:col-span-5'}
              onChanged={scheduleReload}
            />
          ) : null}

          {showActions ? (
            <PlayerActionsCard
              player={{
                name: player.name,
                steamId: player.steamId,
                online: player.online,
                live: player.live,
              }}
              canAct={canAct}
              canSanction={canSanction}
              agentReady={Boolean(data.agent?.online && data.agent.versionSupported)}
              onSanctionClick={() => setSanctionOpen(true)}
              onChanged={scheduleReload}
            />
          ) : null}
        </div>
      ) : null}

      <PlayerModerationLogCard entries={data.moderationLog ?? []} onRefresh={() => reload(true)} />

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

          <PlayerSanctionsCard sanctions={data.sanctions} />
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

      {sanctionOpen ? (
        <PlayerSanctionModal
          playerName={player.name}
          steamId={player.steamId}
          live={player.live}
          onClose={() => setSanctionOpen(false)}
          onSaved={scheduleReload}
        />
      ) : null}
    </div>
  );
}
