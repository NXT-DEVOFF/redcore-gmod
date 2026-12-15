import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 86_400_000;

interface DailySessionRow {
  day: string;
  sessions: number | bigint;
  uniquePlayers: number | bigint;
  seconds: number | bigint | null;
}

interface DailyMetricRow {
  day: string;
  avgPlayers: number | string | null;
  peakPlayers: number | bigint | null;
  avgCpu: number | string | null;
  avgFps: number | string | null;
  luaErrors: number | bigint | null;
}

function integer(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function decimal(value: unknown, fallback = 0): number {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Agregations calculees uniquement a partir des donnees reellement
   * persistees : sessions joueurs, metriques agent, transactions, sanctions.
   */
  async overview(days: number, serverId?: string) {
    const span = Math.min(Math.max(days, 1), 365);
    const since = new Date(Date.now() - span * DAY_MS);
    const serverFilter = serverId ? Prisma.sql`AND s.serverId = ${serverId}` : Prisma.empty;

    const [sessions, newPlayers, returning, transactions, metrics, perServer, jobs, sanctions] =
      await Promise.all([
        this.prisma.$queryRaw<DailySessionRow[]>(Prisma.sql`
          SELECT DATE_FORMAT(s.startedAt, '%Y-%m-%d') AS day,
                 COUNT(*) AS sessions,
                 COUNT(DISTINCT s.playerId) AS uniquePlayers,
                 COALESCE(SUM(COALESCE(s.durationSec, GREATEST(TIMESTAMPDIFF(SECOND, s.startedAt, NOW()), 0))), 0) AS seconds
          FROM PlayerSession s
          WHERE s.startedAt >= ${since} ${serverFilter}
          GROUP BY day
          ORDER BY day ASC
        `),
        this.prisma.$queryRaw<Array<{ day: string; count: number | bigint }>>(Prisma.sql`
          SELECT DATE_FORMAT(p.firstSeenAt, '%Y-%m-%d') AS day, COUNT(*) AS count
          FROM Player p
          WHERE p.firstSeenAt >= ${since}
          GROUP BY day
          ORDER BY day ASC
        `),
        this.prisma.$queryRaw<Array<{ count: number | bigint }>>(Prisma.sql`
          SELECT COUNT(DISTINCT p.id) AS count
          FROM Player p
          JOIN PlayerSession s ON s.playerId = p.id
          WHERE s.startedAt >= ${since} AND p.firstSeenAt < ${since} ${serverFilter}
        `),
        this.prisma.$queryRaw<Array<{ day: string; count: number | bigint; volume: number | bigint | null }>>(Prisma.sql`
          SELECT DATE_FORMAT(t.occurredAt, '%Y-%m-%d') AS day,
                 COUNT(*) AS count,
                 COALESCE(SUM(t.amount), 0) AS volume
          FROM EconomyTransaction t
          WHERE t.occurredAt >= ${since}
          ${serverId ? Prisma.sql`AND t.serverId = ${serverId}` : Prisma.empty}
          GROUP BY day
          ORDER BY day ASC
        `),
        this.prisma.$queryRaw<DailyMetricRow[]>(Prisma.sql`
          SELECT DATE_FORMAT(m.createdAt, '%Y-%m-%d') AS day,
                 AVG(m.players) AS avgPlayers,
                 MAX(m.players) AS peakPlayers,
                 AVG(m.cpuPercent) AS avgCpu,
                 AVG(m.fps) AS avgFps,
                 SUM(m.luaErrors) AS luaErrors
          FROM ServerMetric m
          WHERE m.createdAt >= ${since}
          ${serverId ? Prisma.sql`AND m.serverId = ${serverId}` : Prisma.empty}
          GROUP BY day
          ORDER BY day ASC
        `),
        this.prisma.$queryRaw<
          Array<{
            id: string;
            name: string;
            environment: string;
            uniquePlayers: number | bigint;
            sessions: number | bigint;
            seconds: number | bigint | null;
            peakPlayers: number | bigint | null;
          }>
        >(Prisma.sql`
          SELECT s.id, s.name, s.environment,
                 COUNT(DISTINCT ps.playerId) AS uniquePlayers,
                 COUNT(ps.id) AS sessions,
                 COALESCE(SUM(COALESCE(ps.durationSec, TIMESTAMPDIFF(SECOND, ps.startedAt, NOW()))), 0) AS seconds,
                 (SELECT MAX(sm.players) FROM ServerMetric sm WHERE sm.serverId = s.id AND sm.createdAt >= ${since}) AS peakPlayers
          FROM GameServer s
          LEFT JOIN PlayerSession ps ON ps.serverId = s.id AND ps.startedAt >= ${since}
          ${serverId ? Prisma.sql`WHERE s.id = ${serverId}` : Prisma.empty}
          GROUP BY s.id, s.name, s.environment
          ORDER BY sessions DESC, s.name ASC
        `),
        this.prisma.playerJobStat.findMany({
          orderBy: { seconds: 'desc' },
          take: 12,
          select: { job: true, seconds: true },
        }),
        this.prisma.sanction.groupBy({
          by: ['type'],
          where: { createdAt: { gte: since } },
          _count: { _all: true },
        }),
      ]);

    const daily = new Map<
      string,
      {
        day: string;
        sessions: number;
        uniquePlayers: number;
        playtimeHours: number;
        newPlayers: number;
        transactions: number;
        volume: number;
        avgPlayers: number;
        peakPlayers: number;
        luaErrors: number;
      }
    >();

    const ensure = (day: string) => {
      const current = daily.get(day);
      if (current) return current;
      const created = {
        day,
        sessions: 0,
        uniquePlayers: 0,
        playtimeHours: 0,
        newPlayers: 0,
        transactions: 0,
        volume: 0,
        avgPlayers: 0,
        peakPlayers: 0,
        luaErrors: 0,
      };
      daily.set(day, created);
      return created;
    };

    for (let index = span - 1; index >= 0; index -= 1) {
      ensure(dayKey(new Date(Date.now() - index * DAY_MS)));
    }
    for (const row of sessions) {
      const entry = ensure(row.day);
      entry.sessions = integer(row.sessions);
      entry.uniquePlayers = integer(row.uniquePlayers);
      entry.playtimeHours = round(integer(row.seconds) / 3600);
    }
    for (const row of newPlayers) ensure(row.day).newPlayers = integer(row.count);
    for (const row of transactions) {
      const entry = ensure(row.day);
      entry.transactions = integer(row.count);
      entry.volume = integer(row.volume);
    }
    for (const row of metrics) {
      const entry = ensure(row.day);
      entry.avgPlayers = round(decimal(row.avgPlayers));
      entry.peakPlayers = integer(row.peakPlayers);
      entry.luaErrors = integer(row.luaErrors);
    }

    const series = [...daily.values()].sort((a, b) => a.day.localeCompare(b.day));
    const totalSessions = series.reduce((total, entry) => total + entry.sessions, 0);
    const totalSeconds = Math.round(series.reduce((total, entry) => total + entry.playtimeHours, 0) * 3600);
    const totalNewPlayers = series.reduce((total, entry) => total + entry.newPlayers, 0);
    const totalTransactions = series.reduce((total, entry) => total + entry.transactions, 0);
    const totalVolume = series.reduce((total, entry) => total + entry.volume, 0);

    return {
      range: { days: span, since: since.toISOString(), serverId: serverId ?? null },
      kpis: {
        sessions: totalSessions,
        uniquePlayers: Math.max(...series.map((entry) => entry.uniquePlayers), 0),
        playtimeHours: round(totalSeconds / 3600),
        avgSessionMinutes: totalSessions > 0 ? round(totalSeconds / totalSessions / 60) : 0,
        newPlayers: totalNewPlayers,
        returningPlayers: integer(returning[0]?.count),
        transactions: totalTransactions,
        volume: totalVolume,
        peakPlayers: Math.max(...series.map((entry) => entry.peakPlayers), 0),
      },
      series,
      servers: perServer.map((row) => ({
        id: row.id,
        name: row.name,
        environment: row.environment,
        uniquePlayers: integer(row.uniquePlayers),
        sessions: integer(row.sessions),
        playtimeHours: round(integer(row.seconds) / 3600),
        peakPlayers: integer(row.peakPlayers),
      })),
      jobs: jobs.map((row) => ({ job: row.job, hours: round(row.seconds / 3600) })),
      sanctions: {
        total: sanctions.reduce((total, entry) => total + entry._count._all, 0),
        byType: sanctions
          .map((entry) => ({ type: entry.type, count: entry._count._all }))
          .sort((a, b) => b.count - a.count),
      },
      generatedAt: new Date().toISOString(),
    };
  }

  async csv(days: number, serverId?: string): Promise<string> {
    const overview = await this.overview(days, serverId);
    const header = [
      'jour',
      'sessions',
      'joueurs_uniques',
      'heures_de_jeu',
      'nouveaux_joueurs',
      'transactions',
      'volume',
      'joueurs_moyens',
      'pic_joueurs',
      'erreurs_lua',
    ];
    const lines = [header.join(',')];
    for (const row of overview.series) {
      lines.push(
        [
          row.day,
          row.sessions,
          row.uniquePlayers,
          row.playtimeHours,
          row.newPlayers,
          row.transactions,
          row.volume,
          row.avgPlayers,
          row.peakPlayers,
          row.luaErrors,
        ].join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }
}
