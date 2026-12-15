'use client';

import * as React from 'react';
import Link from 'next/link';
import { Search, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useRealtime } from '@/lib/use-realtime';
import { formatDateTime, formatDuration, formatRelative } from '@/lib/format';
import { Badge, Button, Card, EmptyState, Input, LoadingBlock, Table, Td, Th } from '@/components/ui';
import { InlineNotice } from '@/components/overlay';

interface PlayerRow {
  id: string;
  steamId: string;
  name: string;
  online: boolean;
  lastSeenAt: string;
  totalPlaytimeSec: number;
  riskScore: number;
  live: { serverName: string; job: string | null; ping: number | null } | null;
}

export default function PlayersPage(): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');
  const [onlineOnly, setOnlineOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const { data, loading, error, reload } = useAsync(
    () =>
      api<{ players: PlayerRow[]; total: number; online: number; page: number; pageSize: number }>(
        `/players?page=${page}&pageSize=25${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}${
          onlineOnly ? '&online=true' : ''
        }`,
      ),
    [page, debounced, onlineOnly],
  );

  useRealtime({ onPlayers: () => void reload(true) });

  const players = data?.players ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">
            Annuaire
          </p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">Joueurs</h1>
          <p className="mt-0.5 text-[12px] text-faint">
            {data ? `${data.total} joueur(s) connu(s) · ${data.online} en ligne` : 'Chargement…'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pseudo, SteamID…"
              className="w-56 pl-8"
            />
          </div>
          <Button
            size="sm"
            variant={onlineOnly ? 'primary' : 'secondary'}
            onClick={() => {
              setOnlineOnly((value) => !value);
              setPage(1);
            }}
          >
            En ligne uniquement
          </Button>
        </div>
      </div>

      {error ? (
        <InlineNotice tone="danger" title="Chargement impossible">
          {error}
        </InlineNotice>
      ) : null}

      <Card>
        {loading && !data ? (
          <LoadingBlock />
        ) : players.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Aucun joueur"
            description="Les joueurs apparaissent des que l'agent REDCORE d'un serveur transmet un instantane. Aucun profil n'est invente."
            action={
              debounced || onlineOnly ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setQuery('');
                    setOnlineOnly(false);
                  }}
                >
                  Reinitialiser les filtres
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Joueur</Th>
                  <Th>SteamID</Th>
                  <Th>Presence</Th>
                  <Th>Metier</Th>
                  <Th>Temps de jeu</Th>
                  <Th>Derniere connexion</Th>
                  <Th>Risque</Th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.id} className="transition-colors hover:bg-raised/40">
                    <Td>
                      <Link href={`/players/${player.id}`} className="group flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-raised text-[10px] font-semibold text-muted">
                          {player.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span>
                          <span className="block text-[12.5px] text-ink group-hover:text-white">
                            {player.name}
                          </span>
                          {player.live ? (
                            <span className="block text-[10.5px] text-faint">{player.live.serverName}</span>
                          ) : null}
                        </span>
                      </Link>
                    </Td>
                    <Td>
                      <span className="font-mono text-[11px]">{player.steamId}</span>
                    </Td>
                    <Td>
                      {player.online ? (
                        <Badge tone="success" dot>
                          En ligne
                        </Badge>
                      ) : (
                        <Badge tone="muted">Hors ligne</Badge>
                      )}
                    </Td>
                    <Td>{player.live?.job ?? '—'}</Td>
                    <Td>{formatDuration(player.totalPlaytimeSec)}</Td>
                    <Td>{player.online ? formatRelative(player.lastSeenAt) : formatDateTime(player.lastSeenAt)}</Td>
                    <Td>
                      <span className={player.riskScore > 60 ? 'text-danger' : 'text-muted'}>
                        {player.riskScore}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <div className="flex items-center justify-between px-3 py-2.5">
              <p className="text-[11px] text-faint">
                Page {data?.page ?? 1} sur {totalPages}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Precedent
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
