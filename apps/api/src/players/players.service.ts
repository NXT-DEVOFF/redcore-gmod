import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { LivePlayer, PlayerSteamAccountSummary } from '@redcore/shared';
import { LiveStateService } from '../common/live-state.service';
import { PrismaService } from '../prisma/prisma.service';

export interface PlayerListParams {
  q?: string;
  serverId?: string;
  onlineOnly?: boolean;
  page: number;
  pageSize: number;
}

@Injectable()
export class PlayersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
  ) {}

  async list(params: PlayerListParams) {
    const page = Math.max(1, params.page);
    const pageSize = Math.min(Math.max(params.pageSize, 1), 100);

    const liveIndex = await this.liveIndex();

    const where: Prisma.PlayerWhereInput = {};
    if (params.q) {
      where.OR = [
        { name: { contains: params.q } },
        { steamId: { contains: params.q } },
        { steamId32: { contains: params.q } },
      ];
    }
    if (params.serverId) where.lastServerId = params.serverId;
    if (params.onlineOnly) where.steamId = { in: [...liveIndex.keys()] };

    const [rows, total] = await Promise.all([
      this.prisma.player.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.player.count({ where }),
    ]);

    return {
      total,
      page,
      pageSize,
      online: liveIndex.size,
      players: rows.map((player) => {
        const live = liveIndex.get(player.steamId);
        return {
          id: player.id,
          steamId: player.steamId,
          steamId32: player.steamId32,
          name: player.name,
          avatarUrl: player.avatarUrl,
          firstSeenAt: player.firstSeenAt.toISOString(),
          lastSeenAt: player.lastSeenAt.toISOString(),
          totalPlaytimeSec: player.totalPlaytimeSec,
          tags: player.tags,
          riskScore: player.riskScore,
          online: Boolean(live),
          live: live ?? null,
        };
      }),
    };
  }

  async detail(id: string, includeSteamAccount = false) {
    const player = await this.prisma.player.findUnique({ where: { id } });
    if (!player) {
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }

    const [identities, sessions, jobStats, sanctions, steamAccount] = await Promise.all([
      this.prisma.playerIdentity.findMany({
        where: { playerId: id },
        orderBy: { lastSeenAt: 'desc' },
        take: 40,
      }),
      this.prisma.playerSession.findMany({
        where: { playerId: id },
        orderBy: { startedAt: 'desc' },
        take: 25,
      }),
      this.prisma.playerJobStat.findMany({
        where: { playerId: id },
        orderBy: { seconds: 'desc' },
        take: 20,
      }),
      this.prisma.sanction.findMany({
        where: { steamId: player.steamId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      includeSteamAccount
        ? this.prisma.steamAccount.findUnique({ where: { steamId: player.steamId } })
        : Promise.resolve(null),
    ]);

    const serverIds = [...new Set(sessions.map((session) => session.serverId))];
    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: serverIds } },
      select: { id: true, name: true, slug: true },
    });
    const serverNames = new Map(servers.map((server) => [server.id, server.name]));

    const live = (await this.liveIndex()).get(player.steamId) ?? null;
    const steamSummary: PlayerSteamAccountSummary | null = steamAccount
      ? {
          id: steamAccount.id,
          steamId: steamAccount.steamId,
          displayName: steamAccount.displayName,
          status: steamAccount.status,
        }
      : null;

    return {
      player: {
        id: player.id,
        steamId: player.steamId,
        steamId32: player.steamId32,
        name: player.name,
        avatarUrl: player.avatarUrl,
        firstSeenAt: player.firstSeenAt.toISOString(),
        lastSeenAt: player.lastSeenAt.toISOString(),
        totalPlaytimeSec: player.totalPlaytimeSec,
        riskScore: player.riskScore,
        notes: player.notes,
        tags: player.tags,
        online: Boolean(live),
        live,
      },
      identities: identities.map((identity) => ({
        name: identity.name,
        firstSeenAt: identity.firstSeenAt.toISOString(),
        lastSeenAt: identity.lastSeenAt.toISOString(),
      })),
      sessions: sessions.map((session) => ({
        id: session.id,
        serverId: session.serverId,
        serverName: serverNames.get(session.serverId) ?? 'Serveur supprime',
        startedAt: session.startedAt.toISOString(),
        endedAt: session.endedAt ? session.endedAt.toISOString() : null,
        durationSec: session.durationSec,
      })),
      jobStats: jobStats.map((stat) => ({ job: stat.job, seconds: stat.seconds })),
      steamAccount: steamSummary,
      sanctions: sanctions.map((sanction) => ({
        id: sanction.id,
        type: sanction.type,
        reason: sanction.reason,
        createdAt: sanction.createdAt.toISOString(),
        expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
        revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
      })),
    };
  }

  /** Index steamId -> etat temps reel (serveur, metier, ping). */
  private async liveIndex(): Promise<Map<string, LivePlayer & { serverId: string; serverName: string }>> {
    const onlineServerIds = this.liveState.onlineAgents();
    const index = new Map<string, LivePlayer & { serverId: string; serverName: string }>();
    if (onlineServerIds.length === 0) return index;

    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: onlineServerIds } },
      select: { id: true, name: true },
    });
    const names = new Map(servers.map((server) => [server.id, server.name]));

    for (const serverId of onlineServerIds) {
      for (const player of this.liveState.getPlayers(serverId)) {
        index.set(player.steamId, {
          ...player,
          serverId,
          serverName: names.get(serverId) ?? 'Serveur inconnu',
        });
      }
    }
    return index;
  }
}
