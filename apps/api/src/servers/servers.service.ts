import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AgentCommandType, Prisma } from '@prisma/client';
import { AGENT_TOKEN_PREFIX, type ServerView } from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';
import { LiveStateService } from '../common/live-state.service';
import type { AuthUser } from '../common/types';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { PterodactylService } from '../pterodactyl/pterodactyl.service';
import { isAgentOnline, slugify, toServerView } from './servers.mapper';
import type { ConsoleCommandDto, CreateServerDto, PowerDto, UpdateServerDto } from './dto';

const STEAM_ID_64 = /^\d{17}$/;

// Seules ces actions joueur passent par /servers/:id/commands. Les commandes
// internes (GIVE_MONEY, GIVE_ITEM, GIVE_VEHICLE, LUA, SYNC_SANCTIONS, CONSOLE) ont leurs propres
// endpoints et permissions.
const PLAYER_COMMAND_TYPES: readonly AgentCommandType[] = [
  'KICK',
  'MESSAGE',
  'ANNOUNCE',
  'TELEPORT',
  'SLAY',
  'FREEZE',
  'UNFREEZE',
  'SET_JOB',
];

const STATUS_FOR_POWER: Record<PowerDto['action'], 'STARTING' | 'STOPPING' | 'OFFLINE'> = {
  start: 'STARTING',
  restart: 'STARTING',
  stop: 'STOPPING',
  kill: 'OFFLINE',
};

@Injectable()
export class ServersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly pterodactyl: PterodactylService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ read

  async list(): Promise<ServerView[]> {
    const servers = await this.prisma.gameServer.findMany({
      orderBy: [{ environment: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        environment: true,
        status: true,
        ip: true,
        port: true,
        region: true,
        maxPlayers: true,
        mapName: true,
        maintenance: true,
        agentTokenHash: true,
        agentTokenPrefix: true,
        agentLastSeenAt: true,
        agentVersion: true,
        pterodactylServerId: true,
        pterodactylIdentifier: true,
        createdAt: true,
      },
    });
    return servers.map((server) =>
      toServerView(server, this.liveState.getSnapshot(server.id), this.agentConnected(server)),
    );
  }

  async get(id: string): Promise<ServerView> {
    const server = await this.requireServer(id);
    return toServerView(server, this.liveState.getSnapshot(id), this.agentConnected(server));
  }

  async metrics(id: string, hours: number): Promise<{
    serverId: string;
    points: { at: string; cpu: number | null; ramMb: number | null; players: number; fps: number | null }[];
    retentionDays: number;
  }> {
    await this.requireServer(id);
    const since = new Date(Date.now() - Math.min(Math.max(hours, 1), 168) * 3_600_000);
    const rows = await this.prisma.serverMetric.findMany({
      where: { serverId: id, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
      take: 2000,
    });
    return {
      serverId: id,
      retentionDays: env.metricsRetentionDays,
      points: rows.map((row) => ({
        at: row.createdAt.toISOString(),
        cpu: row.cpuPercent,
        ramMb: row.ramMb,
        players: row.players,
        fps: row.fps,
      })),
    };
  }

  async logs(id: string, limit = 120) {
    await this.requireServer(id);
    const rows = await this.prisma.consoleLog.findMany({
      where: { serverId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 400),
    });
    return {
      lines: rows.reverse().map((row) => ({
        id: row.id,
        stream: row.stream,
        line: row.line,
        at: row.createdAt.toISOString(),
      })),
    };
  }

  async events(id: string, limit = 30) {
    await this.requireServer(id);
    const rows = await this.prisma.serverEvent.findMany({
      where: { serverId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    });
    return {
      events: rows.map((row) => ({
        id: row.id,
        type: row.type,
        severity: row.severity,
        message: row.message,
        metadata: row.metadata,
        at: row.createdAt.toISOString(),
      })),
    };
  }

  // ----------------------------------------------------------------- write

  async create(dto: CreateServerDto, actor: AuthUser): Promise<{ server: ServerView; agentToken: string }> {
    const slug = await this.uniqueSlug(dto.slug ?? slugify(dto.name));
    const token = `${AGENT_TOKEN_PREFIX}${this.crypto.randomToken(32)}`;

    const server = await this.prisma.gameServer.create({
      data: {
        name: dto.name.trim(),
        slug,
        description: dto.description?.trim() || null,
        environment: dto.environment ?? 'PRODUCTION',
        ip: dto.ip?.trim() || null,
        port: dto.port ?? null,
        region: dto.region?.trim() || null,
        maxPlayers: dto.maxPlayers ?? 32,
        mapName: dto.mapName?.trim() || null,
        pterodactylServerId: dto.pterodactylServerId?.trim() || null,
        pterodactylIdentifier: dto.pterodactylIdentifier?.trim() || null,
        agentTokenHash: this.crypto.hashToken(token),
        agentTokenPrefix: token.slice(0, 16),
        agentTokenCreatedAt: new Date(),
        createdById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'server.created',
      targetType: 'server',
      targetId: server.id,
      metadata: { name: server.name, slug: server.slug, environment: server.environment },
    });

    return {
      server: toServerView(server, this.liveState.getSnapshot(server.id), false),
      agentToken: token,
    };
  }

  async update(id: string, dto: UpdateServerDto, actor: AuthUser): Promise<ServerView> {
    const existing = await this.requireServer(id);

    if (dto.maintenance !== undefined && dto.maintenance !== existing.maintenance) {
      await this.prisma.serverEvent.create({
        data: {
          serverId: id,
          type: 'MAINTENANCE',
          severity: dto.maintenance ? 'WARNING' : 'INFO',
          message: dto.maintenance ? 'Serveur passe en maintenance.' : 'Maintenance terminee.',
          metadata: { note: dto.maintenanceNote ?? null, actor: actor.email },
        },
      });
    }

    const server = await this.prisma.gameServer.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
        environment: dto.environment,
        ip: dto.ip === undefined ? undefined : dto.ip.trim() || null,
        port: dto.port,
        region: dto.region === undefined ? undefined : dto.region.trim() || null,
        maxPlayers: dto.maxPlayers,
        mapName: dto.mapName === undefined ? undefined : dto.mapName.trim() || null,
        pterodactylServerId:
          dto.pterodactylServerId === undefined ? undefined : dto.pterodactylServerId.trim() || null,
        pterodactylIdentifier:
          dto.pterodactylIdentifier === undefined
            ? undefined
            : dto.pterodactylIdentifier.trim() || null,
        maintenance: dto.maintenance,
        maintenanceNote:
          dto.maintenanceNote === undefined ? undefined : dto.maintenanceNote.trim() || null,
        status:
          dto.maintenance === true
            ? 'MAINTENANCE'
            : dto.maintenance === false
              ? existing.status
              : undefined,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'server.updated',
      targetType: 'server',
      targetId: id,
      metadata: { fields: Object.keys(dto) },
    });

    return toServerView(server, this.liveState.getSnapshot(id), this.agentConnected(server));
  }

  async remove(id: string, actor: AuthUser): Promise<{ success: true }> {
    const server = await this.requireServer(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'server.deleted',
      targetType: 'server',
      targetId: id,
      metadata: { name: server.name, slug: server.slug },
    });
    await this.prisma.gameServer.delete({ where: { id } });
    this.liveState.forget(id);
    return { success: true };
  }

  async rotateAgentToken(
    id: string,
    actor: AuthUser,
  ): Promise<{ agentToken: string; prefix: string; createdAt: string }> {
    await this.requireServer(id);
    const token = `${AGENT_TOKEN_PREFIX}${this.crypto.randomToken(32)}`;
    const server = await this.prisma.gameServer.update({
      where: { id },
      data: {
        agentTokenHash: this.crypto.hashToken(token),
        agentTokenPrefix: token.slice(0, 16),
        agentTokenCreatedAt: new Date(),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'server.agent_token.rotated',
      targetType: 'server',
      targetId: id,
    });
    return {
      agentToken: token,
      prefix: server.agentTokenPrefix ?? '',
      createdAt: (server.agentTokenCreatedAt ?? new Date()).toISOString(),
    };
  }

  async revokeAgentToken(id: string, actor: AuthUser): Promise<{ success: true }> {
    await this.requireServer(id);
    await this.prisma.gameServer.update({
      where: { id },
      data: { agentTokenHash: null, agentTokenPrefix: null, agentTokenCreatedAt: null },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'server.agent_token.revoked',
      targetType: 'server',
      targetId: id,
    });
    return { success: true };
  }

  // ------------------------------------------------------- Pterodactyl paths

  async power(id: string, dto: PowerDto, actor: AuthUser): Promise<{ success: true; status: string }> {
    const server = await this.requireServer(id);
    if (!server.pterodactylIdentifier) {
      throw new BadRequestException({
        code: 'PTERODACTYL_UNLINKED',
        message:
          "Ce serveur n'est pas associe a un serveur Pterodactyl : l'alimentation distante est indisponible.",
      });
    }

    await this.pterodactyl.power(server.pterodactylIdentifier, dto.action);
    const status = STATUS_FOR_POWER[dto.action];
    await this.prisma.gameServer.update({ where: { id }, data: { status } });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `server.power.${dto.action}`,
      targetType: 'server',
      targetId: id,
      metadata: { pterodactylIdentifier: server.pterodactylIdentifier },
    });
    return { success: true, status };
  }

  async resources(id: string): Promise<{
    available: boolean;
    reason?: string;
    state?: string;
    cpuPercent?: number;
    memoryBytes?: number;
    diskBytes?: number;
    networkRxBytes?: number;
    networkTxBytes?: number;
    uptimeMs?: number;
  }> {
    const server = await this.requireServer(id);
    if (!server.pterodactylIdentifier) {
      return {
        available: false,
        reason:
          "Aucun serveur Pterodactyl associe : les ressources du panel ne peuvent pas etre lues.",
      };
    }
    const resources = await this.pterodactyl.getResources(server.pterodactylIdentifier);
    return {
      available: true,
      state: resources.state,
      cpuPercent: resources.cpuPercent,
      memoryBytes: resources.memoryBytes,
      diskBytes: resources.diskBytes,
      networkRxBytes: resources.networkRxBytes,
      networkTxBytes: resources.networkTxBytes,
      uptimeMs: resources.uptimeMs,
    };
  }

  // ------------------------------------------------------------- execution

  /**
   * Une commande console emprunte le chemin reel disponible :
   * 1. l'agent REDCORE si le serveur de jeu est connecte (execution Lua/console) ;
   * 2. sinon l'API client Pterodactyl (console RCON du panel).
   * Si aucun des deux n'est disponible, l'erreur est explicite : aucune
   * commande n'est simulee.
   */
  async executeConsole(
    id: string,
    dto: ConsoleCommandDto,
    actor: AuthUser,
  ): Promise<{ delivery: 'agent' | 'pterodactyl'; commandId?: string }> {
    const server = await this.requireServer(id);
    const command = dto.command.trim();
    if (!command) throw new BadRequestException('Commande vide.');

    if (this.agentConnected(server)) {
      const created = await this.prisma.agentCommand.create({
        data: {
          serverId: id,
          type: 'CONSOLE',
          payload: { command },
          requestedById: actor.id,
        },
      });
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'server.console.execute',
        targetType: 'server',
        targetId: id,
        metadata: { command, delivery: 'agent', commandId: created.id },
      });
      return { delivery: 'agent', commandId: created.id };
    }

    if (server.pterodactylIdentifier) {
      await this.pterodactyl.sendCommand(server.pterodactylIdentifier, command);
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'server.console.execute',
        targetType: 'server',
        targetId: id,
        metadata: { command, delivery: 'pterodactyl' },
      });
      return { delivery: 'pterodactyl' };
    }

    throw new ConflictException({
      code: 'NO_EXECUTION_PATH',
      message:
        "Commande non envoyee : l'agent REDCORE est hors ligne et aucun serveur Pterodactyl n'est associe.",
    });
  }

  async dispatchPlayerCommand(
    id: string,
    input: { type: AgentCommandType; payload: Record<string, unknown> },
    actor: AuthUser,
  ): Promise<{ commandId: string; status: string }> {
    const server = await this.requireServer(id);
    if (!PLAYER_COMMAND_TYPES.includes(input.type)) {
      throw new BadRequestException({
        code: 'COMMAND_NOT_ALLOWED',
        message: "Cette commande n'est pas autorisee par cet endpoint.",
      });
    }
    if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) {
      throw new BadRequestException({
        code: 'INVALID_PAYLOAD',
        message: 'payload doit etre un objet JSON.',
      });
    }
    this.assertCommandPayload(input.type, input.payload);

    if (!this.agentConnected(server)) {
      throw new ConflictException({
        code: 'AGENT_OFFLINE',
        message:
          "L'agent REDCORE de ce serveur est hors ligne : l'action ne peut pas etre delivree.",
      });
    }

    const created = await this.prisma.agentCommand.create({
      data: {
        serverId: id,
        type: input.type,
        payload: input.payload as Prisma.InputJsonValue,
        requestedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `server.command.${input.type.toLowerCase()}`,
      targetType: 'server',
      targetId: id,
      metadata: { payload: input.payload, commandId: created.id },
    });
    return { commandId: created.id, status: created.status };
  }

  async listCommands(id: string, limit = 30) {
    await this.requireServer(id);
    const rows = await this.prisma.agentCommand.findMany({
      where: { serverId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    });
    return {
      commands: rows.map((row) => ({
        id: row.id,
        type: row.type,
        status: row.status,
        payload: row.payload,
        output: row.output,
        error: row.error,
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      })),
    };
  }

  private assertCommandPayload(type: AgentCommandType, payload: Record<string, unknown>): void {
    const target = payload.steamId;
    const requiresTarget: AgentCommandType[] = [
      'KICK',
      'TELEPORT',
      'SLAY',
      'FREEZE',
      'UNFREEZE',
      'SET_JOB',
      'MESSAGE',
    ];

    if (type === 'LUA') {
      throw new BadRequestException({
        code: 'LUA_EXEC_DISABLED',
        message:
          "L'execution Lua ad-hoc est desactivee. Elle sera disponible avec le Studio et le pipeline de deploiement (Phase 5), avec validation humaine.",
      });
    }
    if (requiresTarget.includes(type)) {
      if (typeof target !== 'string' || (!STEAM_ID_64.test(target) && target !== 'all')) {
        throw new BadRequestException({
          code: 'INVALID_TARGET',
          message: 'steamId doit etre un SteamID64 valide ou "all".',
        });
      }
    }
    if (type === 'CONSOLE' && (typeof payload.command !== 'string' || payload.command.length > 512)) {
      throw new BadRequestException('payload.command est requis (512 caracteres maximum).');
    }
    if ((type === 'MESSAGE' || type === 'ANNOUNCE') && typeof payload.text !== 'string') {
      throw new BadRequestException('payload.text est requis.');
    }
    if (type === 'SET_JOB' && typeof payload.job !== 'string') {
      throw new BadRequestException('payload.job est requis.');
    }
    if (type === 'TELEPORT' && (typeof payload.x !== 'number' || typeof payload.y !== 'number' || typeof payload.z !== 'number')) {
      throw new BadRequestException('payload.x/y/z sont requis pour une teleportation.');
    }
  }

  async livePlayers(id: string) {
    await this.requireServer(id);
    return { serverId: id, players: this.liveState.getPlayers(id) };
  }

  // ---------------------------------------------------------------- helpers

  async requireServer(id: string) {
    const server = await this.prisma.gameServer.findUnique({ where: { id } });
    if (!server) {
      throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    return server;
  }

  private agentConnected(server: { id: string; agentLastSeenAt: Date | null }): boolean {
    return this.liveState.isAgentOnline(server.id) || isAgentOnline(server.agentLastSeenAt);
  }

  private async uniqueSlug(base: string): Promise<string> {
    const root = slugify(base) || 'serveur';
    let candidate = root;
    let counter = 2;
    while (await this.prisma.gameServer.findUnique({ where: { slug: candidate }, select: { id: true } })) {
      candidate = `${root}-${counter}`;
      counter += 1;
    }
    return candidate;
  }
}
