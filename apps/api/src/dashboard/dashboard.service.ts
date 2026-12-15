import { Injectable } from '@nestjs/common';
import { LiveStateService } from '../common/live-state.service';
import { PrismaService } from '../prisma/prisma.service';
import { ServersService } from '../servers/servers.service';

const BUCKET_MINUTES = 30;

interface Bucket {
  cpu: number[];
  ram: number[];
  fps: number[];
  playersByServer: Map<string, number>;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly servers: ServersService,
  ) {}

  async overview() {
    const since24h = new Date(Date.now() - 24 * 3_600_000);
    const since6h = new Date(Date.now() - 6 * 3_600_000);

    const [serverViews, uniquePlayers, openTickets, sanctions24h, alerts24h, deployments, audit, events] =
      await Promise.all([
        this.servers.list(),
        this.prisma.player.count(),
        this.prisma.ticket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] } } }),
        this.prisma.sanction.count({
          where: { createdAt: { gte: since24h }, revokedAt: null },
        }),
        this.prisma.serverEvent.count({
          where: {
            createdAt: { gte: since24h },
            severity: { in: ['WARNING', 'CRITICAL'] },
            type: { not: 'ONLINE' },
          },
        }),
        this.prisma.deployment.findMany({
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, environment: true, version: true, status: true, createdAt: true },
        }),
        this.prisma.auditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: {
            id: true,
            actorLabel: true,
            action: true,
            targetType: true,
            targetId: true,
            createdAt: true,
          },
        }),
        this.prisma.serverEvent.findMany({
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: {
            id: true,
            serverId: true,
            type: true,
            severity: true,
            message: true,
            createdAt: true,
            server: { select: { name: true } },
          },
        }),
      ]);

    const playersOnline = serverViews.reduce((sum, server) => sum + server.live.players, 0);
    const agentsOnline = serverViews.filter((server) => server.agent.online).length;
    const online = serverViews.filter((server) => server.status === 'ONLINE').length;
    const maintenance = serverViews.filter((server) => server.maintenance).length;
    const offline = serverViews.length - online - maintenance;

    const series = await this.metricsSeries(since6h);

    return {
      kpis: {
        serversTotal: serverViews.length,
        serversOnline: online,
        serversOffline: offline,
        serversMaintenance: maintenance,
        playersOnline,
        uniquePlayers,
        agentsOnline,
        openTickets,
        sanctions24h,
        alerts24h,
        availability:
          serverViews.length > 0 ? Math.round((online / serverViews.length) * 1000) / 10 : null,
        cpuAverage: this.average(serverViews.map((server) => server.live.cpuPercent)),
        ramTotalMb: serverViews.reduce((sum, server) => sum + (server.live.ramMb ?? 0), 0),
      },
      servers: serverViews,
      series,
      events: events.map((event) => ({
        id: event.id,
        serverId: event.serverId,
        serverName: event.server.name,
        type: event.type,
        severity: event.severity,
        message: event.message,
        at: event.createdAt.toISOString(),
      })),
      audit: audit.map((entry) => ({
        id: entry.id,
        actorLabel: entry.actorLabel,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        at: entry.createdAt.toISOString(),
      })),
      deployments: deployments.map((deployment) => ({
        id: deployment.id,
        environment: deployment.environment,
        version: deployment.version,
        status: deployment.status,
        createdAt: deployment.createdAt.toISOString(),
      })),
    };
  }

  /** Agrege les metriques reelles en tranches de 30 minutes. */
  private async metricsSeries(since: Date) {
    const rows = await this.prisma.serverMetric.findMany({
      where: { createdAt: { gte: since } },
      select: { serverId: true, createdAt: true, cpuPercent: true, ramMb: true, players: true, fps: true },
      orderBy: { createdAt: 'asc' },
      take: 4000,
    });

    if (rows.length === 0) {
      return { points: [], hasData: false, bucketMinutes: BUCKET_MINUTES, since: since.toISOString() };
    }

    const bucketMs = BUCKET_MINUTES * 60_000;
    const buckets = new Map<number, Bucket>();

    for (const row of rows) {
      const key = Math.floor(row.createdAt.getTime() / bucketMs) * bucketMs;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { cpu: [], ram: [], fps: [], playersByServer: new Map() };
        buckets.set(key, bucket);
      }
      if (row.cpuPercent !== null) bucket.cpu.push(row.cpuPercent);
      if (row.ramMb !== null) bucket.ram.push(row.ramMb);
      if (row.fps !== null) bucket.fps.push(row.fps);
      // On garde le dernier echantillon de chaque serveur dans la tranche.
      bucket.playersByServer.set(row.serverId, row.players);
    }

    const points = [...buckets.entries()]
      .sort(([a], [b]) => a - b)
      .map(([key, bucket]) => ({
        at: new Date(key).toISOString(),
        cpu: this.average(bucket.cpu),
        ramMb: this.average(bucket.ram),
        fps: this.average(bucket.fps),
        players: [...bucket.playersByServer.values()].reduce((sum, value) => sum + value, 0),
      }));

    return {
      points,
      hasData: true,
      bucketMinutes: BUCKET_MINUTES,
      since: since.toISOString(),
      onlineAgents: this.liveState.onlineAgents().length,
    };
  }

  private average(values: (number | null)[]): number | null {
    const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (numbers.length === 0) return null;
    return Math.round((numbers.reduce((sum, value) => sum + value, 0) / numbers.length) * 10) / 10;
  }
}
