import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  MODERATION_LOG_LIMIT,
  agentVersionStatus,
  type LivePlayer,
  type PlayerAgentStatus,
  type PlayerSteamAccountSummary,
} from '@redcore/shared';
import { LiveStateService } from '../common/live-state.service';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { isAgentOnline } from '../servers/servers.mapper';
import {
  MODERATION_ACTION_TYPES,
  auditMetadataString,
  buildModerationLog,
  type ActionCommandRow,
  type ScreenAuditRow,
} from './player-moderation-log';

const SANCTION_PREVIEW_LIMIT = 25;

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

  async detail(
    id: string,
    options: { includeSteamAccount?: boolean; includeScreenLog?: boolean } = {},
  ) {
    const { includeSteamAccount = false, includeScreenLog = false } = options;
    const player = await this.prisma.player.findUnique({ where: { id } });
    if (!player) {
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }

    const [identities, sessions, jobStats, sanctions, steamAccount, commands] = await Promise.all([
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
        take: MODERATION_LOG_LIMIT,
      }),
      includeSteamAccount
        ? this.prisma.steamAccount.findUnique({ where: { steamId: player.steamId } })
        : Promise.resolve(null),
      this.prisma.agentCommand.findMany({
        where: {
          type: { in: MODERATION_ACTION_TYPES },
          payload: { path: '$.steamId', equals: player.steamId },
        },
        orderBy: { createdAt: 'desc' },
        take: MODERATION_LOG_LIMIT,
        include: { requestedBy: { select: { id: true, displayName: true, email: true } } },
      }),
    ]);

    let screenLogs: ScreenAuditRow[] = [];
    if (includeScreenLog) {
      screenLogs = await this.prisma.auditLog.findMany({
        where: {
          action: { in: ['player.screen.watch', 'player.screen.stop'] },
          targetType: 'player',
          targetId: id,
        },
        orderBy: { createdAt: 'desc' },
        take: MODERATION_LOG_LIMIT,
        include: { actor: { select: { id: true, displayName: true, email: true } } },
      });
    }

    const commandAuthors = await this.recoverCommandAuthors(commands);
    const live = (await this.liveIndex()).get(player.steamId) ?? null;
    const serverIds = [
      ...new Set([
        ...(live?.serverId ? [live.serverId] : []),
        ...(player.lastServerId ? [player.lastServerId] : []),
        ...sessions.map((session) => session.serverId),
        ...sanctions.map((sanction) => sanction.serverId).filter((serverId): serverId is string => Boolean(serverId)),
        ...commands.map((command) => command.serverId),
        ...screenLogs
          .map((log) => auditMetadataString(log.metadata, 'serverId'))
          .filter((serverId): serverId is string => Boolean(serverId)),
      ]),
    ];
    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: serverIds } },
      select: {
        id: true,
        name: true,
        slug: true,
        agentLastSeenAt: true,
        agentVersion: true,
        status: true,
      },
    });
    const serversById = new Map(servers.map((server) => [server.id, server]));
    const serverNames = new Map(servers.map((server) => [server.id, server.name]));

    const relevantServerId = live?.serverId ?? player.lastServerId ?? sessions[0]?.serverId ?? null;
    const relevantServer = relevantServerId ? serversById.get(relevantServerId) ?? null : null;
    let agent: PlayerAgentStatus | null = null;
    if (relevantServer) {
      const snapshot = this.liveState.getSnapshot(relevantServer.id);
      const online = this.liveState.isAgentOnline(relevantServer.id) || isAgentOnline(relevantServer.agentLastSeenAt);
      const version = snapshot.agentVersion ?? relevantServer.agentVersion ?? null;
      const lastSeenCandidates = [
        relevantServer.agentLastSeenAt?.getTime() ?? null,
        snapshot.lastSeenAt ? Date.parse(snapshot.lastSeenAt) : null,
      ].filter((value): value is number => value !== null && Number.isFinite(value));
      agent = {
        serverId: relevantServer.id,
        serverName: relevantServer.name,
        online,
        version,
        ...agentVersionStatus(version),
        lastSeenAt: lastSeenCandidates.length > 0 ? new Date(Math.max(...lastSeenCandidates)).toISOString() : null,
        offlineAfterSec: env.agentOfflineAfterSec,
      };
    }

    const moderationLog = buildModerationLog({
      steamId: player.steamId,
      commands,
      sanctions,
      screenLogs,
      commandAuthors,
      serverNames,
    });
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
      agent,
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
      sanctions: sanctions.slice(0, SANCTION_PREVIEW_LIMIT).map((sanction) => ({
        id: sanction.id,
        type: sanction.type,
        reason: sanction.reason,
        createdByLabel: sanction.createdByLabel,
        createdAt: sanction.createdAt.toISOString(),
        expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
        revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
        revokedByLabel: sanction.revokedByLabel,
        revokedReason: sanction.revokedReason,
      })),
      moderationLog,
    };
  }

  /**
   * Un compte supprime met requestedById a NULL (onDelete: SetNull). L'audit
   * d'envoi conserve le libelle d'auteur et l'identifiant de la commande :
   * on le retrouve pour ne pas afficher un auteur errone.
   */
  private async recoverCommandAuthors(commands: ActionCommandRow[]): Promise<Map<string, string>> {
    const missingIds = commands.filter((command) => !command.requestedBy).map((command) => command.id);
    const authors = new Map<string, string>();
    if (missingIds.length === 0) return authors;

    const entries = await this.prisma.auditLog.findMany({
      where: {
        OR: missingIds.map((commandId) => ({
          metadata: { path: '$.commandId', equals: commandId },
        })),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(missingIds.length * 3, 150),
      select: { actorLabel: true, metadata: true },
    });

    const wanted = new Set(missingIds);
    for (const entry of entries) {
      const commandId = auditMetadataString(entry.metadata, 'commandId');
      const authorLabel = entry.actorLabel.trim();
      if (!commandId || !wanted.has(commandId) || authors.has(commandId) || !authorLabel) continue;
      authors.set(commandId, authorLabel);
    }
    return authors;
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
