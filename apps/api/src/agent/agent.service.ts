import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { agentVersionStatus, parseSteamAccountId, type LivePlayer } from '@redcore/shared';
import { AutomationsService } from '../automations/automations.service';
import { LiveStateService } from '../common/live-state.service';
import type { AgentContext } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OperationsService } from '../operations/operations.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SteamAccountsService } from '../steam-accounts/steam-accounts.service';
import type {
  AgentAddonsDto,
  AgentCommandResultDto,
  AgentConsoleDto,
  AgentEventsDto,
  AgentHeartbeatDto,
  AgentPlayersDto,
} from './dto';

/** Delai avant de reproposer une commande livree mais jamais confirmee. */
const COMMAND_REDELIVERY_DELAY_MS = 30_000;

@Injectable()
export class AgentService {
  private readonly logger = new Logger('Agent');
  private readonly positionPersistAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    private readonly operations: OperationsService,
    private readonly automations: AutomationsService,
    private readonly steamAccounts: SteamAccountsService,
  ) {}

  // -------------------------------------------------------------- heartbeat

  async heartbeat(agent: AgentContext, dto: AgentHeartbeatDto): Promise<{ ok: true; status: string }> {
    const wasOnline = this.liveState.isAgentOnline(agent.id);
    const previousSnapshot = this.liveState.getSnapshot(agent.id);

    const metrics = {
      cpuPercent: dto.metrics.cpuPercent ?? null,
      ramMb: dto.metrics.ramMb ?? null,
      players: dto.metrics.players,
      maxPlayers: dto.metrics.maxPlayers,
      fps: dto.metrics.fps ?? null,
      tickrate: dto.metrics.tickrate ?? null,
      uptimeSec: dto.metrics.uptimeSec ?? null,
      luaErrors: dto.metrics.luaErrors ?? 0,
    };

    const { shouldPersistMetric } = this.liveState.recordHeartbeat(agent.id, {
      agentVersion: dto.agentVersion ?? null,
      map: dto.map ?? null,
      gamemode: dto.gamemode ?? null,
      metrics,
    });

    const server = await this.prisma.gameServer.findUnique({
      where: { id: agent.id },
      select: { maintenance: true, status: true, agentVersion: true },
    });
    const targetStatus = server?.maintenance ? 'MAINTENANCE' : 'ONLINE';
    const statusChanged = server?.status !== targetStatus;
    const previousVersion = previousSnapshot.agentVersion ?? server?.agentVersion ?? null;
    const seenAt = new Date();

    await this.prisma.gameServer.update({
      where: { id: agent.id },
      data: {
        agentLastSeenAt: seenAt,
        agentVersion: dto.agentVersion ?? undefined,
        mapName: dto.map ?? undefined,
        gamemode: dto.gamemode ?? undefined,
        status: targetStatus,
        lastOnlineAt: seenAt,
        maxPlayers: dto.metrics.maxPlayers > 0 ? dto.metrics.maxPlayers : undefined,
      },
    });

    if (!wasOnline) {
      await this.prisma.serverEvent.create({
        data: {
          serverId: agent.id,
          type: 'ONLINE',
          severity: 'INFO',
          message: `Agent REDCORE connecte (${dto.agentVersion ?? 'version inconnue'}).`,
        },
      });
      this.realtime.emitServersChanged('agent-online');
    }

    if (shouldPersistMetric) {
      await this.prisma.serverMetric.create({
        data: {
          serverId: agent.id,
          cpuPercent: metrics.cpuPercent,
          ramMb: metrics.ramMb ? Math.round(metrics.ramMb) : null,
          players: metrics.players,
          maxPlayers: metrics.maxPlayers,
          fps: metrics.fps,
          tickrate: metrics.tickrate,
          uptimeSec: metrics.uptimeSec,
          luaErrors: metrics.luaErrors,
        },
      });
    }

    this.realtime.emitMetrics(agent.id, metrics);
    void this.automations
      .onMetrics({
        serverId: agent.id,
        serverName: agent.name,
        players: metrics.players,
        luaErrors: metrics.luaErrors,
        cpuPercent: metrics.cpuPercent ?? undefined,
        source: 'HEARTBEAT',
      })
      .catch((error) => this.logger.warn(`Automatisation metrique : ${String(error)}`));
    // Un heartbeat n'est pas un changement d'etat : n'emettre que si l'agent
    // vient de revenir ou si le statut cible a reellement change. Sans cela,
    // chaque heartbeat declenchait un rafraichissement de toutes les vues.
    if (!wasOnline || statusChanged) {
      this.realtime.emitServerStatus(agent.id, targetStatus);
    }
    const version = dto.agentVersion ?? null;
    if (!wasOnline || previousVersion !== version) {
      this.realtime.emitAgentPresence(agent.id, {
        online: true,
        version,
        ...agentVersionStatus(version),
        lastSeenAt: seenAt.toISOString(),
      });
    }
    return { ok: true, status: targetStatus };
  }

  // ---------------------------------------------------------------- players

  async ingestPlayers(agent: AgentContext, dto: AgentPlayersDto): Promise<{ ok: true; count: number }> {
    const players = dto.players as LivePlayer[];
    this.liveState.setPlayers(agent.id, players);
    this.realtime.emitPlayers(agent.id, players, this.liveState.getSnapshot(agent.id).agentVersion);
    await this.persistPositions(agent, players);

    const now = new Date();
    const activeSteamIds = new Set(players.map((player) => player.steamId));

    const [known, openSessions] = await Promise.all([
      this.prisma.player.findMany({
        where: { steamId: { in: [...activeSteamIds] } },
        select: { id: true, steamId: true, name: true },
      }),
      this.prisma.playerSession.findMany({
        where: { serverId: agent.id, endedAt: null },
        select: { id: true, playerId: true, startedAt: true, player: { select: { steamId: true } } },
      }),
    ]);

    const bySteam = new Map(known.map((player) => [player.steamId, player]));
    const sessionsBySteam = new Map(
      openSessions.map((session) => [session.player.steamId, session]),
    );

    for (const player of players) {
      const existing = bySteam.get(player.steamId);
      let playerId: string;

      if (!existing) {
        const created = await this.prisma.player.create({
          data: {
            steamId: player.steamId,
            steamId32: parseSteamAccountId(player.steamId)?.steamId32 ?? null,
            name: player.name,
            lastServerId: agent.id,
            lastSeenAt: now,
          },
          select: { id: true },
        });
        playerId = created.id;
        await this.prisma.playerIdentity.create({
          data: { playerId, name: player.name },
        });
      } else {
        playerId = existing.id;
        if (existing.name !== player.name) {
          await this.prisma.player.update({
            where: { id: playerId },
            data: { name: player.name, lastSeenAt: now, lastServerId: agent.id },
          });
          await this.prisma.playerIdentity.upsert({
            where: { playerId_name: { playerId, name: player.name } },
            create: { playerId, name: player.name },
            update: { lastSeenAt: now },
          });
        }
      }

      if (!sessionsBySteam.has(player.steamId)) {
        await this.prisma.playerSession.create({
          data: { playerId, serverId: agent.id },
        });
      }
    }

    // Les comptes joueurs Steam naissent aussi du dossier joueur : creation des
    // comptes manquants et synchronisation du pseudo, sans toucher au statut ni
    // aux notes internes geres par le staff.
    try {
      await this.steamAccounts.syncFromPlayerDossiers(players);
    } catch (error) {
      this.logger.warn(`Synchronisation des comptes Steam impossible : ${String(error)}`);
    }

    for (const session of openSessions) {
      if (activeSteamIds.has(session.player.steamId)) continue;
      const durationSec = Math.max(
        0,
        Math.round((now.getTime() - session.startedAt.getTime()) / 1000),
      );
      await this.prisma.$transaction([
        this.prisma.playerSession.update({
          where: { id: session.id },
          data: { endedAt: now, durationSec },
        }),
        this.prisma.player.update({
          where: { id: session.playerId },
          data: { totalPlaytimeSec: { increment: durationSec } },
        }),
      ]);
    }

    return { ok: true, count: players.length };
  }

  private async persistPositions(agent: AgentContext, players: LivePlayer[]): Promise<void> {
    const now = Date.now();
    const last = this.positionPersistAt.get(agent.id) ?? 0;
    if (now - last < 60_000) return;
    const samples = players
      .filter((player) => player.position)
      .slice(0, 500)
      .map((player) => ({
        serverId: agent.id,
        steamId: player.steamId,
        playerName: player.name.slice(0, 120),
        job: player.job?.slice(0, 120) ?? null,
        map: null as string | null,
        x: player.position!.x,
        y: player.position!.y,
        z: player.position!.z,
      }));
    if (samples.length === 0) return;

    this.positionPersistAt.set(agent.id, now);
    try {
      const server = await this.prisma.gameServer.findUnique({
        where: { id: agent.id },
        select: { mapName: true },
      });
      await this.prisma.playerPositionSample.createMany({
        data: samples.map((sample) => ({ ...sample, map: server?.mapName ?? null })),
      });
    } catch (error) {
      this.logger.warn(`Positions non persistees pour ${agent.slug}: ${String(error)}`);
    }
  }

  async ingestEconomy(agent: AgentContext, dto: { transactions: Parameters<OperationsService['ingestEconomy']>[1]['transactions'] }) {
    return this.operations.ingestEconomy(agent.id, dto);
  }

  async ingestTicket(agent: AgentContext, dto: Parameters<OperationsService['ingestAgentTicket']>[1]) {
    return this.operations.ingestAgentTicket(agent.id, dto);
  }

  // ---------------------------------------------------------------- console

  async ingestConsole(agent: AgentContext, dto: AgentConsoleDto): Promise<{ ok: true; stored: number }> {
    if (dto.lines.length === 0) return { ok: true, stored: 0 };

    await this.prisma.consoleLog.createMany({
      data: dto.lines.map((line) => ({
        serverId: agent.id,
        stream: (line.stream ?? 'SERVER') as 'SERVER' | 'AGENT' | 'SYSTEM' | 'COMMAND',
        line: line.line.slice(0, 4000),
      })),
    });

    const now = new Date();
    for (const line of dto.lines.slice(-100)) {
      this.realtime.emitConsole(agent.id, (line.stream ?? 'SERVER') as 'SERVER', line.line, now);
    }
    return { ok: true, stored: dto.lines.length };
  }

  // ----------------------------------------------------------------- events

  async ingestEvents(agent: AgentContext, dto: AgentEventsDto): Promise<{ ok: true }> {
    if (dto.events.length === 0) return { ok: true };

    await this.prisma.serverEvent.createMany({
      data: dto.events.map((event) => ({
        serverId: agent.id,
        type: event.type,
        severity: event.severity,
        message: event.message.slice(0, 2000),
        metadata: (event.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      })),
    });

    for (const event of dto.events) {
      this.logger.log(`[${agent.slug}] ${event.severity} ${event.type}: ${event.message}`);
      if (event.severity === 'CRITICAL') {
        await this.notifications.notifyPermission('servers.view', {
          level: 'CRITICAL',
          title: `Alerte critique — ${agent.name}`,
          body: event.message.slice(0, 1000),
          link: `/servers/${agent.id}`,
        });
      }
    }

    this.realtime.emitServersChanged('agent-events');
    for (const event of dto.events) {
      void this.automations
        .onServerEvent({
          serverId: agent.id,
          serverName: agent.name,
          eventType: event.type,
          severity: event.severity,
          message: event.message,
          source: 'AGENT_EVENT',
        })
        .catch((error) => this.logger.warn(`Automatisation evenement : ${String(error)}`));
    }
    return { ok: true };
  }

  // ----------------------------------------------------------------- addons

  async ingestAddons(agent: AgentContext, dto: AgentAddonsDto): Promise<{ ok: true; count: number }> {
    for (const addon of dto.addons) {
      await this.prisma.serverAddon.upsert({
        where: { serverId_name: { serverId: agent.id, name: addon.name.slice(0, 190) } },
        create: {
          serverId: agent.id,
          name: addon.name.slice(0, 190),
          version: addon.version?.slice(0, 64) ?? null,
          workshopId: addon.workshopId?.slice(0, 64) ?? null,
        },
        update: {
          version: addon.version?.slice(0, 64) ?? null,
          workshopId: addon.workshopId?.slice(0, 64) ?? null,
          detectedAt: new Date(),
          enabled: true,
        },
      });
    }
    return { ok: true, count: dto.addons.length };
  }

  // --------------------------------------------------------------- commands

  async pollCommands(agent: AgentContext) {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - COMMAND_REDELIVERY_DELAY_MS);
    // Une commande DELIVERED sans resultat apres le delai est reproposee :
    // si la reponse HTTP s'est perdue, l'agent la recevra au sondage suivant
    // (il deduplique les commandes deja executees par leur identifiant).
    const commands = await this.prisma.agentCommand.findMany({
      where: {
        serverId: agent.id,
        OR: [
          { status: 'PENDING' },
          { status: 'DELIVERED', deliveredAt: { lt: staleBefore } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: 10,
    });

    if (commands.length > 0) {
      await this.prisma.agentCommand.updateMany({
        where: {
          id: { in: commands.map((command) => command.id) },
          // Ne jamais ecraser un resultat DONE/FAILED arrive entre-temps.
          status: { in: ['PENDING', 'DELIVERED'] },
        },
        data: { status: 'DELIVERED', deliveredAt: now },
      });
    }

    return {
      commands: commands.map((command) => ({
        id: command.id,
        type: command.type.toLowerCase(),
        payload: command.payload,
        createdAt: command.createdAt.toISOString(),
      })),
    };
  }

  async reportCommandResult(
    agent: AgentContext,
    commandId: string,
    dto: AgentCommandResultDto,
  ): Promise<{ ok: true }> {
    const command = await this.prisma.agentCommand.findFirst({
      where: { id: commandId, serverId: agent.id },
    });
    if (!command) {
      throw new NotFoundException({
        code: 'COMMAND_NOT_FOUND',
        message: 'Commande introuvable pour ce serveur.',
      });
    }

    await this.prisma.agentCommand.update({
      where: { id: command.id },
      data: {
        status: dto.status,
        output: dto.output?.slice(0, 4000) ?? null,
        error: dto.error?.slice(0, 2000) ?? null,
        completedAt: new Date(),
      },
    });

    this.realtime.emitCommandResult(agent.id, command.id, dto.status === 'DONE', dto.output ?? null);
    await this.operations.completeDeploymentCommand(
      command.id,
      dto.status === 'DONE',
      dto.output ?? null,
      dto.error ?? null,
    );

    if (command.type === 'GIVE_MONEY' || command.type === 'GIVE_ITEM' || command.type === 'GIVE_VEHICLE') {
      const payload = command.payload;
      const grantId =
        payload && typeof payload === 'object' && !Array.isArray(payload) && typeof payload.grantId === 'string'
          ? payload.grantId
          : null;
      if (grantId) {
        const done = dto.status === 'DONE';
        await this.prisma.rewardGrant.updateMany({
          where: { id: grantId, commandId: command.id, serverId: agent.id, status: 'PENDING' },
          data: {
            status: done ? 'COMPLETED' : 'FAILED',
            completedAt: new Date(),
            error: done ? null : (dto.error ?? dto.output ?? 'Echec sans detail.').slice(0, 2000),
          },
        });
      }
    }

    if (dto.status === 'FAILED' && command.requestedById) {
      await this.notifications.notify({
        userIds: [command.requestedById],
        level: 'WARNING',
        title: 'Action refusee ou echouee',
        body: `${command.type} sur ${agent.name} : ${dto.error ?? 'echec sans detail.'}`,
        link: `/servers/${agent.id}`,
      });
    }

    return { ok: true };
  }

  // -------------------------------------------------------------- sanctions

  /**
   * Sanctions actives poussees vers l'agent pour cache local. En Phase 1 la
   * table est vide (aucune sanction creee) : l'agent recoit donc une liste
   * vide, ce qui est exact et sans effet.
   */
  async activeSanctions(agent: AgentContext) {
    const now = new Date();
    const sanctions = await this.prisma.sanction.findMany({
      where: {
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        AND: [{ OR: [{ serverId: null }, { serverId: agent.id }] }],
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    return {
      sanctions: sanctions.map((sanction) => ({
        steamId: sanction.steamId,
        type: sanction.type.toLowerCase(),
        reason: sanction.reason,
        expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
      })),
    };
  }
}
