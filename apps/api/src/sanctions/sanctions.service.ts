import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit.service';
import { LiveStateService } from '../common/live-state.service';
import type { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { CreateSanctionDto, RevokeSanctionDto, SanctionListQueryDto } from './dto';

const SANCTION_LABELS: Record<string, string> = {
  BAN: 'Bannissement definitif',
  TEMPBAN: 'Bannissement temporaire',
  MUTE: 'Mute vocal / chat',
  GAG: 'Gag chat',
  JAIL: 'Jail',
  WARN: 'Avertissement',
  KICK: 'Expulsion',
  BLACKLIST: 'Blacklist reseau',
};

const IMMEDIATE_TYPES = new Set(['BAN', 'TEMPBAN', 'BLACKLIST', 'KICK']);

@Injectable()
export class SanctionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly liveState: LiveStateService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(query: SanctionListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 25, 1), 100);
    const state = query.state ?? 'active';
    const now = new Date();

    const where: Prisma.SanctionWhereInput = {};
    if (state === 'active') {
      where.revokedAt = null;
      where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }];
    } else if (state === 'revoked') {
      where.NOT = { revokedAt: null };
    }
    if (query.type) where.type = query.type;
    if (query.steamId) where.steamId = query.steamId;
    if (query.serverId) where.serverId = query.serverId;
    if (query.q) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { reason: { contains: query.q } },
            { steamId: { contains: query.q } },
            { createdByLabel: { contains: query.q } },
          ],
        },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.sanction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.sanction.count({ where }),
    ]);

    const serverNames = await this.serverNames([...new Set(rows.map((row) => row.serverId).filter((id): id is string => Boolean(id)))]);
    const playerNames = await this.playerNames([...new Set(rows.map((row) => row.steamId))]);

    return {
      total,
      page,
      pageSize,
      state,
      sanctions: rows.map((sanction) => this.toView(sanction, serverNames, playerNames)),
      stats: await this.stats(),
    };
  }

  async stats() {
    const now = new Date();
    const since24h = new Date(Date.now() - 24 * 3_600_000);
    const [activeBans, activeMutes, warns24h, created24h, revoked24h] = await Promise.all([
      this.prisma.sanction.count({
        where: {
          type: { in: ['BAN', 'TEMPBAN', 'BLACKLIST'] },
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      this.prisma.sanction.count({
        where: {
          type: { in: ['MUTE', 'GAG'] },
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      this.prisma.sanction.count({ where: { type: 'WARN', createdAt: { gte: since24h } } }),
      this.prisma.sanction.count({ where: { createdAt: { gte: since24h } } }),
      this.prisma.sanction.count({ where: { revokedAt: { gte: since24h } } }),
    ]);
    return { activeBans, activeMutes, warns24h, created24h, revoked24h };
  }

  async create(dto: CreateSanctionDto, actor: AuthUser) {
    if (dto.scope === 'SERVER' && !dto.serverId) {
      throw new BadRequestException({
        code: 'SERVER_REQUIRED',
        message: 'Une sanction limitee a un serveur doit preciser serverId.',
      });
    }

    const server = dto.serverId
      ? await this.prisma.gameServer.findUnique({ where: { id: dto.serverId }, select: { id: true, name: true } })
      : null;
    if (dto.serverId && !server) {
      throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }

    const player = await this.prisma.player.findUnique({ where: { steamId: dto.steamId }, select: { id: true } });
    const expiresAt = dto.expiresInHours
      ? new Date(Date.now() + dto.expiresInHours * 3_600_000)
      : null;

    if (dto.type === 'TEMPBAN' && !expiresAt) {
      throw new BadRequestException({
        code: 'TEMP_BAN_EXPIRY_REQUIRED',
        message: 'Un bannissement temporaire necessite une duree (expiresInHours).',
      });
    }

    const sanction = await this.prisma.sanction.create({
      data: {
        type: dto.type,
        scope: dto.scope,
        steamId: dto.steamId,
        playerId: player?.id ?? null,
        serverId: dto.scope === 'SERVER' ? dto.serverId ?? null : null,
        reason: dto.reason.trim(),
        evidence: dto.evidence?.trim() || null,
        createdById: actor.id,
        createdByLabel: actor.displayName || actor.email,
        expiresAt,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `sanction.${dto.type.toLowerCase()}.created`,
      targetType: 'sanction',
      targetId: sanction.id,
      metadata: {
        steamId: dto.steamId,
        scope: dto.scope,
        serverId: dto.serverId ?? null,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        reason: dto.reason,
      },
    });

    await this.notifications.notifyPermission('sanctions.view', {
      level: dto.type === 'WARN' ? 'WARNING' : 'INFO',
      title: `${SANCTION_LABELS[dto.type] ?? dto.type} — ${dto.steamId}`,
      body: `${actor.displayName || actor.email} : ${dto.reason}`,
      link: '/modules/sanctions',
    });

    const sync = await this.pushToAgents(dto.scope === 'SERVER' && dto.serverId ? [dto.serverId] : undefined);

    let kickCommandId: string | null = null;
    if ((dto.applyImmediately ?? true) && IMMEDIATE_TYPES.has(dto.type)) {
      kickCommandId = await this.kickIfOnline(dto.steamId, dto.reason, actor, dto.serverId);
    }

    this.realtime.emitSanctionsChanged(sanction.steamId, sanction.playerId);

    return {
      sanction: this.toView(sanction, server ? new Map([[server.id, server.name]]) : new Map(), new Map()),
      agentsSynced: sync,
      kickCommandId,
    };
  }

  async revoke(id: string, dto: RevokeSanctionDto, actor: AuthUser) {
    const sanction = await this.prisma.sanction.findUnique({ where: { id } });
    if (!sanction) {
      throw new NotFoundException({ code: 'SANCTION_NOT_FOUND', message: 'Sanction introuvable.' });
    }
    if (sanction.revokedAt) {
      throw new BadRequestException({ code: 'SANCTION_ALREADY_REVOKED', message: 'Cette sanction est deja levee.' });
    }

    const updated = await this.prisma.sanction.update({
      where: { id },
      data: {
        revokedAt: new Date(),
        revokedByLabel: actor.displayName || actor.email,
        revokedReason: dto.reason?.trim() || 'Levee par un administrateur',
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'sanction.revoked',
      targetType: 'sanction',
      targetId: id,
      metadata: { steamId: sanction.steamId, type: sanction.type, reason: dto.reason ?? null },
    });

    const agentsSynced = await this.pushToAgents(sanction.serverId ? [sanction.serverId] : undefined);
    this.realtime.emitSanctionsChanged(sanction.steamId, sanction.playerId);
    return { sanction: this.toView(updated, new Map(), new Map()), agentsSynced };
  }

  async sync(actor: AuthUser) {
    const agentsSynced = await this.pushToAgents();
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'sanction.sync',
      targetType: 'sanction',
      metadata: { agentsSynced },
    });
    return { agentsSynced };
  }

  async activeForAgent(serverId: string) {
    const now = new Date();
    return this.prisma.sanction.findMany({
      where: {
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        AND: [{ OR: [{ serverId: null }, { serverId }] }],
      },
      select: { steamId: true, type: true, reason: true, expiresAt: true },
      take: 1000,
    });
  }

  // ---------------------------------------------------------------- helpers

  private async pushToAgents(serverIds?: string[]): Promise<number> {
    const targets = serverIds ?? this.liveState.onlineAgents();
    if (targets.length === 0) return 0;

    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: targets } },
      select: { id: true },
    });

    await this.prisma.agentCommand.createMany({
      data: servers.map((server) => ({
        serverId: server.id,
        type: 'SYNC_SANCTIONS' as const,
        payload: {} as Prisma.InputJsonValue,
      })),
    });
    return servers.length;
  }

  private async kickIfOnline(
    steamId: string,
    reason: string,
    actor: AuthUser,
    preferredServerId?: string,
  ): Promise<string | null> {
    const candidates = preferredServerId ? [preferredServerId] : this.liveState.onlineAgents();
    const target = candidates.find((serverId) =>
      this.liveState.getPlayers(serverId).some((player) => player.steamId === steamId),
    );
    if (!target) return null;

    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: target,
        type: 'KICK',
        payload: { steamId, reason: `Sanction — ${reason}`.slice(0, 300) } as Prisma.InputJsonValue,
        requestedById: actor.id,
      },
    });
    this.realtime.emitCommandResult(target, command.id, true, 'Sanction appliquee immediatement');
    return command.id;
  }

  private async serverNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(servers.map((server) => [server.id, server.name]));
  }

  private async playerNames(steamIds: string[]): Promise<Map<string, string>> {
    if (steamIds.length === 0) return new Map();
    const players = await this.prisma.player.findMany({
      where: { steamId: { in: steamIds } },
      select: { steamId: true, name: true, riskScore: true },
    });
    return new Map(players.map((player) => [player.steamId, `${player.name}|${player.riskScore}`]));
  }

  private toView(
    sanction: {
      id: string;
      type: string;
      scope: string;
      steamId: string;
      playerId: string | null;
      serverId: string | null;
      reason: string;
      evidence: string | null;
      createdById: string | null;
      createdByLabel: string;
      expiresAt: Date | null;
      revokedAt: Date | null;
      revokedByLabel: string | null;
      revokedReason: string | null;
      createdAt: Date;
    },
    serverNames: Map<string, string>,
    playerNames: Map<string, string>,
  ) {
    const [name, risk] = (playerNames.get(sanction.steamId) ?? '').split('|');
    return {
      id: sanction.id,
      type: sanction.type,
      label: SANCTION_LABELS[sanction.type] ?? sanction.type,
      scope: sanction.scope,
      steamId: sanction.steamId,
      playerName: name || null,
      riskScore: risk ? Number.parseInt(risk, 10) : null,
      playerId: sanction.playerId,
      serverId: sanction.serverId,
      serverName: sanction.serverId ? serverNames.get(sanction.serverId) ?? 'Serveur supprime' : null,
      reason: sanction.reason,
      evidence: sanction.evidence,
      createdById: sanction.createdById,
      createdByLabel: sanction.createdByLabel,
      expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
      revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
      revokedByLabel: sanction.revokedByLabel,
      revokedReason: sanction.revokedReason,
      active:
        !sanction.revokedAt && (sanction.expiresAt === null || sanction.expiresAt.getTime() > Date.now()),
      createdAt: sanction.createdAt.toISOString(),
    };
  }
}
