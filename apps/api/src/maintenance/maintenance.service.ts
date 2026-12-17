import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { agentVersionStatus } from '@redcore/shared';
import { LiveStateService } from '../common/live-state.service';
import { env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { PterodactylService } from '../pterodactyl/pterodactyl.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { isAgentOnline } from '../servers/servers.mapper';

/**
 * Taches de fond reelles et observables :
 * - bascule un serveur en OFFLINE quand son agent est muet (jamais simule) ;
 * - reconcilie l'etat des serveurs lies a Pterodactyl (source de verite) ;
 * - applique la retention des journaux et metriques.
 */
@Injectable()
export class MaintenanceService implements OnModuleInit {
  private readonly logger = new Logger('Maintenance');
  private tickRunning = false;
  private retentionRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly pterodactyl: PterodactylService,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.logger.log(
      `Surveillance active : agent hors ligne apres ${env.agentOfflineAfterSec}s, retention console ${env.consoleRetentionDays}j / metriques ${env.metricsRetentionDays}j.`,
    );
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (this.tickRunning) return;
    this.tickRunning = true;
    try {
      // Chaque etape est isolee : une base ou un panel momentanement
      // indisponible ne doit pas empecher le nettoyage memoire ni les autres
      // surveillances de tourner.
      try {
        await this.detectOfflineAgents();
      } catch (error) {
        this.logger.warn(
          `Detection des agents hors ligne impossible : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      try {
        await this.reconcilePterodactyl();
      } catch (error) {
        this.logger.warn(
          `Reconciliation Pterodactyl impossible : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      this.liveState.prune();
    } finally {
      this.tickRunning = false;
    }
  }

  private async detectOfflineAgents(): Promise<void> {
    const servers = await this.prisma.gameServer.findMany({
      where: { agentLastSeenAt: { not: null } },
      select: {
        id: true,
        name: true,
        status: true,
        maintenance: true,
        agentLastSeenAt: true,
        agentVersion: true,
        agentTokenHash: true,
        pterodactylIdentifier: true,
      },
    });

    for (const server of servers) {
      const lastSeenAt = server.agentLastSeenAt;
      if (!lastSeenAt) continue;
      // Un jeton revoque est un etat volontaire : ne pas alerter comme une panne.
      if (!server.agentTokenHash) continue;
      if (this.liveState.isAgentOnline(server.id) || isAgentOnline(lastSeenAt)) continue;
      if (server.status === 'MAINTENANCE') continue;

      // Un evenement OFFLINE deja cree depuis le dernier heartbeat signifie que
      // l'alerte a deja ete emise. Cela evite le spam quand Pterodactyl remet
      // le statut du serveur a ONLINE sans qu'un agent ne soit revenu.
      const alreadySignalled = await this.prisma.serverEvent.findFirst({
        where: {
          serverId: server.id,
          type: 'OFFLINE',
          createdAt: { gt: lastSeenAt },
        },
        select: { id: true },
      });

      // Le statut du serveur de jeu reste la source de verite Pterodactyl.
      // Sans panel, l'agent est le seul chemin : on bascule donc en OFFLINE.
      if (!server.pterodactylIdentifier && server.status !== 'OFFLINE') {
        await this.prisma.gameServer.update({
          where: { id: server.id },
          data: { status: 'OFFLINE' },
        });
        this.realtime.emitServerStatus(server.id, 'OFFLINE');
      }

      if (!alreadySignalled) {
        const version = server.agentVersion ?? null;
        this.realtime.emitAgentPresence(server.id, {
          online: false,
          version,
          ...agentVersionStatus(version),
          lastSeenAt: lastSeenAt.toISOString(),
        });
      }

      if (alreadySignalled) continue;

      await this.prisma.serverEvent.create({
        data: {
          serverId: server.id,
          type: 'OFFLINE',
          severity: 'WARNING',
          message: `Agent REDCORE silencieux depuis plus de ${env.agentOfflineAfterSec}s.`,
        },
      });
      await this.notifications.notifyPermission('servers.view', {
        level: 'WARNING',
        title: `Agent hors ligne — ${server.name}`,
        body:
          `Aucun heartbeat depuis ${Math.max(env.agentOfflineAfterSec, Math.round((Date.now() - lastSeenAt.getTime()) / 1000))} s. ` +
          "Verifiez que le serveur GMod est demarre, que l'addon REDCORE est charge, puis executez redcore_status et redcore_test en console serveur.",
        link: `/servers/${server.id}?tab=agent`,
      });
    }
  }

  private async reconcilePterodactyl(): Promise<void> {
    if (!(await this.pterodactyl.isConfigured())) return;

    const servers = await this.prisma.gameServer.findMany({
      where: { pterodactylIdentifier: { not: null }, maintenance: false },
      select: { id: true, pterodactylIdentifier: true, status: true },
      take: 20,
    });

    for (const server of servers) {
      if (!server.pterodactylIdentifier) continue;
      try {
        const resources = await this.pterodactyl.getResources(server.pterodactylIdentifier);
        const nextStatus =
          resources.state === 'running'
            ? 'ONLINE'
            : resources.state === 'starting'
              ? 'STARTING'
              : resources.state === 'stopping'
                ? 'STOPPING'
                : resources.state === 'offline'
                  ? 'OFFLINE'
                  : server.status;

        if (nextStatus !== server.status) {
          await this.prisma.gameServer.update({
            where: { id: server.id },
            data: { status: nextStatus },
          });
          this.realtime.emitServerStatus(server.id, nextStatus);
        }
      } catch (error) {
        // Panel momentanement indisponible : on ne change pas l'etat, on trace.
        this.logger.debug(
          `Reconciliation Pterodactyl ignoree pour ${server.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  @Cron('15 4 * * *')
  async applyRetention(): Promise<void> {
    if (this.retentionRunning) return;
    this.retentionRunning = true;
    try {
      await this.runRetention();
    } catch (error) {
      this.logger.warn(
        `Retention non appliquee : ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.retentionRunning = false;
    }
  }

  private async runRetention(): Promise<void> {
    const now = Date.now();
    const consoleCutoff = new Date(now - env.consoleRetentionDays * 86_400_000);
    const metricsCutoff = new Date(now - env.metricsRetentionDays * 86_400_000);
    const sessionCutoff = new Date(now - 30 * 86_400_000);
    const notificationCutoff = new Date(now - 90 * 86_400_000);
    const loginAttemptCutoff = new Date(now - 30 * 86_400_000);
    const positionsCutoff = new Date(now - 30 * 86_400_000);
    const economyCutoff = new Date(now - 180 * 86_400_000);

    const [consoleDeleted, metricsDeleted, sessionsDeleted, playerSessionsDeleted, commandsDeleted, notificationsDeleted, loginAttemptsDeleted, positionsDeleted, economyDeleted] =
      await Promise.all([
        this.prisma.consoleLog.deleteMany({ where: { createdAt: { lt: consoleCutoff } } }),
        this.prisma.serverMetric.deleteMany({ where: { createdAt: { lt: metricsCutoff } } }),
        this.prisma.session.deleteMany({
          where: { OR: [{ expiresAt: { lt: sessionCutoff } }, { revokedAt: { lt: sessionCutoff } }] },
        }),
        this.prisma.playerAuthSession.deleteMany({
          where: { OR: [{ expiresAt: { lt: sessionCutoff } }, { revokedAt: { lt: sessionCutoff } }] },
        }),
        this.prisma.agentCommand.deleteMany({
          where: { createdAt: { lt: new Date(now - 7 * 86_400_000) } },
        }),
        this.prisma.notification.deleteMany({
          where: { createdAt: { lt: notificationCutoff }, readAt: { not: null } },
        }),
        this.prisma.loginAttempt.deleteMany({ where: { lastAttemptAt: { lt: loginAttemptCutoff } } }),
        this.prisma.playerPositionSample.deleteMany({ where: { sampledAt: { lt: positionsCutoff } } }),
        this.prisma.economyTransaction.deleteMany({ where: { occurredAt: { lt: economyCutoff } } }),
      ]);

    this.logger.log(
      `Retention appliquee : ${consoleDeleted.count} logs, ${metricsDeleted.count} metriques, ${sessionsDeleted.count} sessions, ${playerSessionsDeleted.count} sessions joueur, ${commandsDeleted.count} commandes, ${notificationsDeleted.count} notifications, ${loginAttemptsDeleted.count} tentatives de connexion, ${positionsDeleted.count} positions, ${economyDeleted.count} transactions.`,
    );
  }
}
