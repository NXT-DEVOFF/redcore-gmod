'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Ban, Clock, Gamepad2, ShieldAlert, Users } from 'lucide-react';
import { steamAccountStatusLabel, type PlayerSteamAccountSummary, type SteamAccountStatus } from '@redcore/shared';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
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

const STEAM_STATUS_TONES: Record<SteamAccountStatus, 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'muted',
};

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
    live: { serverName: string; job: string | null; ping: number | null } | null;
  };
  identities: { name: string; firstSeenAt: string; lastSeenAt: string }[];
  sessions: {
    id: string;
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

export default function PlayerDetailPage(): React.ReactElement {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const { can } = useSession();
  const canViewSteam = can('steam-accounts.view');
  const { data, loading, error } = useAsync<PlayerDetail>(() => api<PlayerDetail>(`/players/${id}`), [id]);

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
        Les donnees de ce dossier proviennent uniquement des agents connectes. Aucune capture d’ecran privee
        n’est realisee.
      </div>
    </div>
  );
}
