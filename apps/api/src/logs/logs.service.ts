import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface LogQuery {
  serverId?: string;
  stream?: string;
  q?: string;
  errorsOnly?: boolean;
  page?: number;
  pageSize?: number;
}

const ERROR_PATTERNS = /error|erreur|failed|echec|exception|traceback|stack|crash|lua error/i;

@Injectable()
export class LogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: LogQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 100, 1), 300);

    const where: Prisma.ConsoleLogWhereInput = {};
    if (query.serverId) where.serverId = query.serverId;
    if (query.stream) where.stream = query.stream as 'SERVER' | 'AGENT' | 'SYSTEM' | 'COMMAND' | 'ERROR';
    if (query.q) where.line = { contains: query.q };
    if (query.errorsOnly) {
      where.OR = [
        { stream: 'ERROR' },
        { line: { contains: 'error' } },
        { line: { contains: 'Erreur' } },
        { line: { contains: 'Lua' } },
        { line: { contains: 'stack' } },
      ];
    }

    const [rows, total, streams] = await Promise.all([
      this.prisma.consoleLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.consoleLog.count({ where }),
      this.prisma.consoleLog.groupBy({
        by: ['stream'],
        where: { createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
        _count: { _all: true },
      }),
    ]);

    const serverNames = await this.serverNames([...new Set(rows.map((row) => row.serverId))]);

    return {
      total,
      page,
      pageSize,
      streams: Object.fromEntries(streams.map((row) => [row.stream, row._count._all])),
      lines: rows.map((row) => ({
        id: row.id,
        serverId: row.serverId,
        serverName: serverNames.get(row.serverId) ?? 'Serveur supprime',
        stream: row.stream,
        line: row.line,
        at: row.createdAt.toISOString(),
        suspicious: row.stream === 'ERROR' || ERROR_PATTERNS.test(row.line),
      })),
    };
  }

  async events(limit = 80) {
    const rows = await this.prisma.serverEvent.findMany({
      where: { severity: { in: ['WARNING', 'CRITICAL'] } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
    const serverNames = await this.serverNames([...new Set(rows.map((row) => row.serverId))]);

    return {
      events: rows.map((row) => ({
        id: row.id,
        serverId: row.serverId,
        serverName: serverNames.get(row.serverId) ?? 'Serveur supprime',
        type: row.type,
        severity: row.severity,
        message: row.message,
        metadata: row.metadata,
        at: row.createdAt.toISOString(),
      })),
    };
  }

  async summary() {
    const since24h = new Date(Date.now() - 24 * 3_600_000);
    const [logs24h, errors24h, events24h, critical24h, servers] = await Promise.all([
      this.prisma.consoleLog.count({ where: { createdAt: { gte: since24h } } }),
      this.prisma.consoleLog.count({
        where: {
          createdAt: { gte: since24h },
          OR: [{ stream: 'ERROR' }, { line: { contains: 'Erreur' } }, { line: { contains: 'Lua' } }],
        },
      }),
      this.prisma.serverEvent.count({
        where: { createdAt: { gte: since24h }, severity: { in: ['WARNING', 'CRITICAL'] } },
      }),
      this.prisma.serverEvent.count({
        where: { createdAt: { gte: since24h }, severity: 'CRITICAL' },
      }),
      this.prisma.gameServer.findMany({
        select: { id: true, name: true, status: true, agentLastSeenAt: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      logs24h,
      errors24h,
      events24h,
      critical24h,
      servers: servers.map((server) => ({
        id: server.id,
        name: server.name,
        status: server.status,
        lastSeenAt: server.agentLastSeenAt ? server.agentLastSeenAt.toISOString() : null,
      })),
      retentionDays: 14,
    };
  }

  private async serverNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(servers.map((server) => [server.id, server.name]));
  }
}
